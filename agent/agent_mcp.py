"""ReverseTrace Next MCP entry point. Start only over stdio."""
from __future__ import annotations

import argparse
import asyncio
from pathlib import Path
from typing import Annotated, Any, Literal

try:
    from mcp.server.fastmcp import FastMCP
    from mcp.types import ToolAnnotations
    from pydantic import Field
except ImportError:
    FastMCP = None

from .agent_cli import decode_json, demo, inspect_report, load_bytes, process, scoped

DEMO_PROMPT = """用 ReverseTrace MCP 演示 PCB 自动裁图与配准。不访问真实照片。
1. 调用 pcb_demo_inputs，输出到尚不存在的 demo-input 目录，读取返回的照片路径。
2. 调用 pcb_process，传入这批照片及 negative_image 作为拒识对照，reference=0，输出到尚不存在的 demo-output。
3. 调用 pcb_inspect 读取 demo-output 的报告。逐张报告裁图和配准状态；如有 review，说明原因，并建议在工作台用钢笔或至少三组成对的对应点复核。
4. 给出报告及 .rtproject 的相对路径，让我在 ReverseTrace Next 里导入。保留原图，不上传文件，不把低置信结果当成通过。
如果目录已经存在，使用带递增后缀的新目录，不覆盖旧结果。"""


DEMO_PROMPT_EN = """Demonstrate PCB cropping and registration with ReverseTrace MCP, without accessing real photos.
1. Call pcb_demo_inputs. Choose a new demo-input directory and read the returned paths.
2. Call pcb_process with images plus negative_image as a rejection control. Set reference=0 and choose a new demo-output directory.
3. Call pcb_inspect and report crop and alignment status per layer. For any review result, explain why and suggest checking the pen outline or selecting at least three corresponding point pairs.
4. Return the relative paths to report.json and the .rtproject file for import into ReverseTrace Next. Keep the originals, never upload files, and do not present low-confidence results as accepted.
If an output directory already exists, choose a new one with a numbered suffix rather than overwriting it."""

Locale = Literal["zh-CN", "en"]


def make_demo_prompt(locale: Locale = "zh-CN") -> str:
    return DEMO_PROMPT_EN if locale == "en" else DEMO_PROMPT


def run_batch(workspace, images, output, reference, landmark_path, base_project):
    landmarks = None
    if landmark_path is not None:
        landmarks = decode_json(load_bytes(scoped(workspace, landmark_path), 2 * 1024 * 1024))
        if not isinstance(landmarks, dict):
            raise ValueError("Landmarks must be a JSON object")
    return process(workspace, images or [], output, reference=reference, landmarks=landmarks, base_project=base_project)


def make_batch_prompt(image_paths: str, output: str, locale: Locale = "zh-CN") -> str:
    if locale == "en":
        return (
            "Process only the local PCB photos I listed. Workspace-relative paths, one per line:\n"
            + image_paths
            + "\nCall pcb_process with the first photo as the reference (reference=0). Save to a new directory: "
            + output
            + ". Then call pcb_inspect and report crop and alignment status independently for every layer, including what needs review. Include relative paths to the report and .rtproject file. "
            "Do not upload files, overwrite originals or hand-drawn outlines, or treat fit scores as independent accuracy or proof of electrical connectivity."
        )
    return (
        "仅处理我指定的本机 PCB 照片。以下是工作区内的相对路径（每行一项）：\n"
        + image_paths
        + "\n调用 pcb_process，第一张为参考图（reference=0），结果另存到新目录 "
        + output
        + "。再调用 pcb_inspect，逐张区分裁图和对齐状态，列出通过项、待复核项及报告和 .rtproject 的相对路径。"
        "不要上传文件，不覆盖原图或手工裁图，不把拟合分数当作独立精度或布线验证。"
    )


def make_server(workspace: Path) -> FastMCP:
    workspace = workspace.resolve(strict=True)
    if not workspace.is_dir():
        raise ValueError("The --workspace argument must point to a directory")
    server = FastMCP(
        "ReverseTrace Next",
        instructions=(
            "Offline PCB photo crop and alignment. Use workspace-relative paths only. "
            "Outputs go to a new directory. Never imply a review result is an accepted fit, "
            "a successful fit proves circuit connectivity, or metrics are independent ground truth."
        ),
    )
    run_lock = asyncio.Lock()
    local_writer = ToolAnnotations(readOnlyHint=False, destructiveHint=False, idempotentHint=False, openWorldHint=False)

    @server.tool(annotations=local_writer)
    async def pcb_process(
        output: Annotated[str, Field(description="New workspace-relative output directory", min_length=1)],
        images: Annotated[list[str] | None, Field(description="Workspace-relative image paths; in reference-index order", max_length=64)] = None,
        reference: Annotated[int, Field(ge=0, le=63, description="Zero-based reference image index")] = 0,
        landmarks: Annotated[str | None, Field(description="Optional workspace-relative correspondence JSON file; see project documentation")] = None,
        base_project: Annotated[str | None, Field(description="Optional workspace-relative .rtproject backup to use instead of images")] = None,
    ) -> dict[str, Any]:
        """Crop and align local PCB photos, producing a separate editable project and diagnostic report."""
        async with run_lock:
            return await asyncio.to_thread(
                run_batch, workspace, images, output, reference, landmarks, base_project,
            )

    @server.tool(annotations=local_writer)
    async def pcb_demo_inputs(
        output: Annotated[str, Field(description="New workspace-relative directory for synthetic PCB photos", min_length=1)] = "demo-input",
    ) -> dict[str, Any]:
        """Generate synthetic PCB photos for an offline demonstration; no private photos are needed."""
        async with run_lock:
            return await asyncio.to_thread(demo, workspace, output=output)

    @server.tool(annotations=ToolAnnotations(readOnlyHint=True, destructiveHint=False, idempotentHint=True, openWorldHint=False))
    async def pcb_inspect(
        output: Annotated[str, Field(description="Workspace-relative PCB results directory", min_length=1)],
    ) -> dict[str, Any]:
        """Read the diagnostic results of a previous run, including any stages needing manual review."""
        async with run_lock:
            return await asyncio.to_thread(inspect_report, workspace, output)

    @server.prompt()
    def pcb_demo(locale: Locale = "zh-CN") -> str:
        """Copyable end-to-end demonstration with synthetic PCB photos."""
        return make_demo_prompt(locale)

    @server.prompt()
    def pcb_batch(image_paths: str, output: str = "agent-output", locale: Locale = "zh-CN") -> str:
        """Create a review-first prompt for a user-selected batch."""
        return make_batch_prompt(image_paths, output, locale)

    return server


def main() -> None:
    parser = argparse.ArgumentParser(description="ReverseTrace Next local MCP server (stdio only)")
    parser.add_argument("--workspace", required=True, type=Path, help="Existing dedicated workspace for PCB input and output")
    parser.add_argument("--backend", choices=("auto", "sdk", "stdio"), default="auto")
    args = parser.parse_args()
    if args.backend == "stdio" or (args.backend == "auto" and FastMCP is None):
        from .agent_mcp_stdio import run
        run(args.workspace, run_batch, make_demo_prompt, make_batch_prompt)
    elif FastMCP is None:
        parser.error("Official Python MCP SDK is unavailable; use --backend auto or install mcp<2")
    else:
        make_server(args.workspace).run(transport="stdio")


if __name__ == "__main__":
    main()
