"""Official SDK and dependency-free wire integration tests for local MCP."""
import asyncio
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest

try:
    from mcp import ClientSession, StdioServerParameters
    from mcp.client.stdio import stdio_client
except ImportError:
    ClientSession = None

SCRIPT = str((Path(__file__).resolve().parents[2] / "agent_mcp.py"))
TOOLS = {"pcb_process", "pcb_demo_inputs", "pcb_inspect"}
PROMPTS = {"pcb_demo", "pcb_batch"}
VERSIONS = ("2024-11-05", "2025-03-26", "2025-06-18", "2025-11-25")


def check_results(test, workspace, report, images):
    test.assertTrue(list((workspace / "result").glob("*.rtproject")))
    test.assertTrue((workspace / "result" / "report.json").is_file())
    test.assertEqual(report["status"], "review")
    test.assertEqual(report["review_required"], [len(images)-1])
    test.assertEqual(len(report["layers"]), len(images))
    for layer in report["layers"][:-1]:
        test.assertEqual((layer["crop"]["status"], layer["alignment"]["status"]), ("ok", "ok"))
    test.assertNotIn("aligned_png", report["layers"][-1])


def wire(directory, frames):
    raw = b"".join(
        frame if isinstance(frame, bytes) else json.dumps({"jsonrpc": "2.0", **frame}).encode("utf-8") + b"\n"
        for frame in frames
    )
    proc = subprocess.run(
        [sys.executable, "-B", SCRIPT, "--workspace", directory, "--backend", "stdio"],
        input=raw, capture_output=True, timeout=90,
    )
    if proc.returncode:
        raise RuntimeError(proc.stderr.decode("utf-8", errors="replace"))
    return {item["id"]: item for item in map(json.loads, proc.stdout.splitlines())}


def init(protocol):
    return {"id": 1, "method": "initialize", "params": {
        "protocolVersion": protocol, "capabilities": {}, "clientInfo": {"name": "test", "version": "1"},
    }}


class StdioTest(unittest.TestCase):
    def test_versions_and_wire_limits(self):
        with TemporaryDirectory(prefix="reverse-trace-mcp-versions-") as directory:
            for version in (*VERSIONS, "1990-01-01"):
                results = wire(directory, [init(version), {"id": 2, "method": "ping"}])
                self.assertEqual(results[1]["result"]["protocolVersion"], version if version in VERSIONS else VERSIONS[-1])
                self.assertEqual(results[2]["result"], {})
            results = wire(directory, [b"x" * (1024 * 1024 + 3) + b"\n", init(VERSIONS[-1]), {
                "id": 2, "method": "tools/list",
            }, {"method": "notifications/initialized"}, {
                "id": 3, "method": "nonsense",
            }])
            self.assertEqual(results[None]["error"]["code"], -32700)
            self.assertEqual(results[2]["error"]["code"], -32002)
            self.assertEqual(results[3]["error"]["code"], -32601)

    def test_synthetic_workflow(self):
        with TemporaryDirectory(prefix="reverse-trace-mcp-wire-") as directory:
            names = ["reference.png", "rotated.png", "mirrored.png", "blank.png"]
            images = ["fixture/" + n for n in names]
            results = wire(directory, [
                init(VERSIONS[-1]), {"method": "notifications/initialized"},
                {"id": 2, "method": "tools/list"}, {"id": 3, "method": "prompts/list"},
                {"id": 4, "method": "prompts/get", "params": {"name": "pcb_demo"}},
                {"id": 11, "method": "prompts/get", "params": {"name": "pcb_demo", "arguments": {"locale": "en"}}},
                {"id": 12, "method": "prompts/get", "params": {"name": "pcb_batch", "arguments": {"locale": "en", "output": "my-run", "image_paths": "board.png"}}},
                {"id": 13, "method": "prompts/get", "params": {"name": "pcb_demo", "arguments": {"locale": "unsupported"}}},
                {"id": 5, "method": "tools/call", "params": {"name": "pcb_demo_inputs", "arguments": {"output": "fixture"}}},
                {"id": 6, "method": "tools/call", "params": {"name": "pcb_process", "arguments": {"images": images, "output": "result"}}},
                {"id": 7, "method": "tools/call", "params": {"name": "pcb_inspect", "arguments": {"output": "result"}}},
                {"id": 8, "method": "tools/call", "params": {"name": "pcb_process", "arguments": {"images": images, "output": "result"}}},
                {"id": 9, "method": "tools/call", "params": {"name": "pcb_inspect", "arguments": {"output": ".."}}},
                {"id": 10, "method": "tools/call", "params": {"name": "pcb_process", "arguments": {"output": "result2", "reference": True}}},
            ])
            self.assertEqual({t["name"] for t in results[2]["result"]["tools"]}, TOOLS)
            self.assertEqual({p["name"] for p in results[3]["result"]["prompts"]}, PROMPTS)
            self.assertIn("negative_image", results[4]["result"]["messages"][0]["content"]["text"])
            self.assertIn("演示", results[4]["result"]["messages"][0]["content"]["text"])
            self.assertIn("Demonstrate PCB", results[11]["result"]["messages"][0]["content"]["text"])
            batch = results[12]["result"]["messages"][0]["content"]["text"]
            for expected in ("Process only", "my-run", "board.png"):
                self.assertIn(expected, batch)
            self.assertEqual(results[13]["error"]["code"], -32602)
            self.assertEqual(results[5]["result"]["structuredContent"]["images"], images[:-1])
            for i in (6, 7):
                self.assertFalse(results[i]["result"]["isError"], results[i]["result"]["content"])
            check_results(self, Path(directory), results[7]["result"]["structuredContent"], images)
            for i in (8, 9):
                self.assertTrue(results[i]["result"]["isError"])
            self.assertEqual(results[10]["error"]["code"], -32602)


@unittest.skipUnless(ClientSession, "official MCP SDK not installed (wire tests still exercise the fallback)")
class AgentMCPTest(unittest.IsolatedAsyncioTestCase):
    async def test_stdio_synthetic_workflow(self):
        with TemporaryDirectory(prefix="reverse-trace-mcp-") as directory:
            workspace = Path(directory)
            server = StdioServerParameters(
                command=sys.executable,
                args=["-B", SCRIPT, "--workspace", str(workspace), "--backend", "sdk"],
            )
            async with asyncio.timeout(90):
                async with stdio_client(server) as (recv, send):
                    async with ClientSession(recv, send) as session:
                        await session.initialize()
                        self.assertEqual({t.name for t in (await session.list_tools()).tools}, TOOLS)
                        self.assertEqual({p.name for p in (await session.list_prompts()).prompts}, PROMPTS)
                        prompt = await session.get_prompt("pcb_demo")
                        self.assertIn("negative_image", str(prompt.messages[0].content))
                        english = await session.get_prompt("pcb_demo", arguments={"locale": "en"})
                        self.assertIn("Demonstrate PCB", str(english.messages[0].content))
                        fixture = await session.call_tool("pcb_demo_inputs", {"output": "fixture"})
                        self.assertFalse(fixture.isError, fixture.content)
                        images = fixture.structuredContent["images"] + [fixture.structuredContent["negative_image"]]
                        args = {"images": images, "reference": 0, "output": "result"}
                        run = await session.call_tool("pcb_process", args)
                        self.assertFalse(run.isError, run.content)
                        report = await session.call_tool("pcb_inspect", {"output": "result"})
                        self.assertFalse(report.isError, report.content)
                        check_results(self, workspace, report.structuredContent, images)
                        repeat = await session.call_tool("pcb_process", args)
                        self.assertTrue(repeat.isError, "existing output must not be overwritten")
                        escaped = await session.call_tool("pcb_inspect", {"output": ".."})
                        self.assertTrue(escaped.isError, "paths outside the workspace must be rejected")


if __name__ == "__main__":
    unittest.main(verbosity=2)
