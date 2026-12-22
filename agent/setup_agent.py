"""Install/configure the project-local ReverseTrace Next automation adapter."""
import argparse
import json
import os
import subprocess
import sys
import tomllib
from pathlib import Path

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--configure-only",action="store_true")
    p.add_argument("--with-mcp-sdk",action="store_true",help="optionally install the official SDK backend")
    args=p.parse_args()
    root=Path(__file__).resolve().parent.parent
    env=root/".agent_venv"
    py=env/("Scripts/python.exe" if os.name=="nt" else "bin/python")
    if not args.configure_only:
        if not py.is_file():
            subprocess.run([sys.executable,"-m","venv",str(env)],check=True)
        probe=subprocess.run([str(py),"-B","-c","import cv2,numpy,PIL"],capture_output=True)
        if probe.returncode:
            subprocess.run([str(py),"-m","pip","--disable-pip-version-check","install","--only-binary=:all:",
                            "-r",str(root/"agent"/"requirements.txt")],check=True)
    subprocess.run([str(py),"-B","-c","import cv2,numpy,PIL"],check=True)
    if args.with_mcp_sdk:
        subprocess.run([str(py),"-m","pip","--disable-pip-version-check","install","--only-binary=:all:",
                        "mcp>=1.12,<2"],check=True)
    workspace=root/"Agent_Workspace"
    workspace.mkdir(exist_ok=True)
    d=root/".codex"
    d.mkdir(exist_ok=True)
    cfg=d/"config.toml"
    encode=lambda x:json.dumps(str(x),ensure_ascii=False)
    lines=["[mcp_servers.pcb_reversetrace]",f"command = {encode(py)}",
           'args = ["-B", '+encode(root/"agent_mcp.py")+', "--workspace", '+encode(workspace)+']',
           f"cwd = {encode(root)}","startup_timeout_sec = 30","tool_timeout_sec = 300",
           'enabled_tools = ["pcb_process", "pcb_demo_inputs", "pcb_inspect"]',""]
    content="\n".join(lines)
    expected=tomllib.loads(content)
    if cfg.exists():
        if tomllib.loads(cfg.read_text(encoding="utf-8"))==expected:
            print("Project MCP configuration is already in place.")
        else:
            fragment=d/"reversetrace-mcp.fragment.toml"
            if not fragment.exists():
                with fragment.open("x",encoding="utf-8",newline="\n") as f:
                    f.write(content)
            elif tomllib.loads(fragment.read_text(encoding="utf-8"))!=expected:
                raise RuntimeError("A different MCP fragment exists; inspect before replacing it.")
            print(f"Existing project config was not changed. Merge this fragment: {fragment}")
            return
    else:
        with cfg.open("x",encoding="utf-8",newline="\n") as f:
            f.write(content)
        print(f"Configured project MCP: {cfg}")
    print(f"Automation workspace: {workspace}")
    print("Open this project in a new local Codex session. Confirm project trust only if you trust this code.")

if __name__=="__main__":
    main()
