"""Bounded MCP JSON-RPC fallback over newline-delimited stdio, no SDK/network."""
import json
import sys

from .agent_cli import demo, inspect_report

VERSIONS = ("2024-11-05", "2025-03-26", "2025-06-18", "2025-11-25")
MAX_LINE = 1024 * 1024
MAX_PATH = 500
PATH = {"type": "string", "minLength": 1, "maxLength": MAX_PATH}
OPTIONAL_PATH = {"anyOf": [PATH, {"type": "null"}], "default": None}
PROCESS = {
    "output": PATH,
    "images": {"anyOf": [{"type": "array", "items": PATH, "maxItems": 64}, {"type": "null"}], "default": None},
    "reference": {"type": "integer", "minimum": 0, "maximum": 63, "default": 0},
    "landmarks": OPTIONAL_PATH,
    "base_project": OPTIONAL_PATH,
}
NAMES = {
    "pcb_process": ("Crop and align workspace PCB images; write a separate project and report.", PROCESS, ["output"], False),
    "pcb_demo_inputs": ("Generate local synthetic PCB photos and a negative control.", {"output": {**PATH, "default": "demo-input"}}, [], False),
    "pcb_inspect": ("Read a previous run's report.", {"output": PATH}, ["output"], True),
}
LOCALE_ARG = {"name": "locale", "description": "Prompt language: zh-CN (default) or en", "required": False}
PROMPTS = [
    {"name": "pcb_demo", "description": "End-to-end workflow with synthetic boards", "arguments": [LOCALE_ARG]},
    {"name": "pcb_batch", "description": "Review-first workflow for chosen PCB photos", "arguments": [
        {"name": "image_paths", "description": "Workspace-relative paths, one per line", "required": True},
        {"name": "output", "description": "New result directory", "required": False},
        LOCALE_ARG,
    ]},
]


def _tool_list():
    return [
        {
            "name": name, "description": description,
            "inputSchema": {"type": "object", "properties": properties, "required": required, "additionalProperties": False},
            "annotations": {"readOnlyHint": ro, "destructiveHint": False, "idempotentHint": ro, "openWorldHint": False},
        }
        for name, (description, properties, required, ro) in NAMES.items()
    ]


def _valid(value, spec):
    if "anyOf" in spec:
        return any(_valid(value, form) for form in spec["anyOf"])
    kind = spec["type"]
    if kind == "null":
        return value is None
    if kind == "string":
        return isinstance(value, str) and spec["minLength"] <= len(value) <= spec["maxLength"]
    if kind == "array":
        return isinstance(value, list) and len(value) <= spec["maxItems"] and all(_valid(x, spec["items"]) for x in value)
    return type(value) is int and spec["minimum"] <= value <= spec["maximum"]


def _error(code, message):
    return {"code": code, "message": message}


def _strict_constant(_):
    raise ValueError("non-finite number not allowed")


def run(workspace, run_batch, demo_prompt, batch_prompt):
    workspace = workspace.resolve(strict=True)
    if not workspace.is_dir():
        raise ValueError("The --workspace argument must point to a directory")
    stdin, stdout = sys.stdin.buffer, sys.stdout.buffer
    version = None
    initialized = False

    def emit(response):
        stdout.write(json.dumps({"jsonrpc": "2.0", **response}, ensure_ascii=False, allow_nan=False).encode("utf-8") + b"\n")
        stdout.flush()

    def tool_call(params):
        if not isinstance(params.get("name"), str) or params["name"] not in NAMES:
            raise KeyError("unknown tool")
        name = params["name"]
        _, schema, required, _ = NAMES[name]
        args = params.get("arguments", {})
        if not isinstance(args, dict) or set(args) - set(schema) or set(required) - set(args):
            raise ValueError("tool arguments are missing or unrecognized")
        if not all(_valid(value, schema[key]) for key, value in args.items()):
            raise ValueError("one or more tool argument values are invalid")
        try:
            if name == "pcb_process":
                data = run_batch(workspace, args.get("images"), args["output"], args.get("reference", 0),
                                 args.get("landmarks"), args.get("base_project"))
            elif name == "pcb_demo_inputs":
                data = demo(workspace, args.get("output", "demo-input"))
            else:
                data = inspect_report(workspace, args["output"])
            # No images or raw file bytes are sent over the protocol.
            content = {"content": [{"type": "text", "text": json.dumps(data, ensure_ascii=False, allow_nan=False)}], "isError": False}
            if version != "2024-11-05" and version != "2025-03-26":
                content["structuredContent"] = data
            return content
        except Exception as exc:
            return {"isError": True, "content": [{"type": "text", "text": str(exc)[:1000]}]}

    while line := stdin.readline(MAX_LINE + 1):
        if len(line) > MAX_LINE:
            while line and not line.endswith(b"\n"):
                line = stdin.readline(MAX_LINE + 1)
            emit({"id": None, "error": _error(-32700, "Message too large")})
            continue
        try:
            data = json.loads(line.decode("utf-8"), parse_constant=_strict_constant)
        except (UnicodeError, ValueError, RecursionError):
            emit({"id": None, "error": _error(-32700, "Parse error")})
            continue
        if (not isinstance(data, dict) or data.get("jsonrpc") != "2.0" or not isinstance(data.get("method"), str)
                or ("id" in data and not (data["id"] is None or type(data["id"]) in (int, str)))):
            emit({"id": None, "error": _error(-32600, "Invalid Request")})
            continue
        method = data["method"]
        params = data.get("params", {})
        if "id" not in data:
            if method == "notifications/initialized" and version is not None:
                initialized = True
            continue
        rid = data["id"]
        try:
            if not isinstance(params, dict):
                raise ValueError("params must be an object")
            if method == "ping":
                result = {}
            elif method == "initialize":
                if version is not None or not isinstance(params.get("protocolVersion"), str):
                    raise ValueError("provide one initialize request with a protocolVersion string")
                request = params["protocolVersion"]
                version = request if request in VERSIONS else VERSIONS[-1]
                result = {"protocolVersion": version, "capabilities": {"tools": {"listChanged": False}, "prompts": {"listChanged": False}},
                          "serverInfo": {"name": "ReverseTrace Next", "version": "1.0.0"},
                          "instructions": "Local workspace only. Low confidence requires review and does not prove connectivity."}
            elif not initialized:
                emit({"id": rid, "error": _error(-32002, "Server not initialized")})
                continue
            elif method == "tools/list":
                result = {"tools": _tool_list()}
            elif method == "tools/call":
                result = tool_call(params)
            elif method == "prompts/list":
                result = {"prompts": PROMPTS}
            elif method == "prompts/get":
                name, args = params.get("name"), params.get("arguments", {})
                if not isinstance(args, dict):
                    raise ValueError("prompt arguments must be an object")
                locale = args.get("locale", "zh-CN")
                if locale not in ("zh-CN", "en"):
                    raise ValueError("locale must be zh-CN or en")
                if name == "pcb_demo" and set(args) <= {"locale"}:
                    prompt = demo_prompt(locale)
                elif name == "pcb_batch" and set(args) <= {"image_paths", "output", "locale"}:
                    paths, output = args.get("image_paths"), args.get("output", "agent-output")
                    if not isinstance(paths, str) or not paths.strip() or len(paths) > 64 * MAX_PATH or not _valid(output, PATH):
                        raise ValueError("supply image_paths and optional output strings")
                    prompt = batch_prompt(paths, output, locale)
                else:
                    raise ValueError("prompt name or arguments are invalid")
                result = {"messages": [{"role": "user", "content": {"type": "text", "text": prompt}}]}
            else:
                emit({"id": rid, "error": _error(-32601, "Method not found")})
                continue
            emit({"id": rid, "result": result})
        except (KeyError, ValueError, TypeError) as exc:
            emit({"id": rid, "error": _error(-32602, str(exc)[:1000])})
        except Exception:
            emit({"id": rid, "error": _error(-32603, "Internal error")})
