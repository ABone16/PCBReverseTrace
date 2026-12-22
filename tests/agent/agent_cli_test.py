"""Integration tests for the files emitted by the offline automation pipeline."""
import hashlib
import tempfile
import unittest
from pathlib import Path

from agent.agent_cli import demo, encode_project, inspect_report, process, read_project, scoped

class AgentCLI(unittest.TestCase):
    def test_batch_archive_and_preserved_edits(self):
        with tempfile.TemporaryDirectory(prefix="reverse-agent-") as tmp:
            root=Path(tmp)
            sample=demo(root)
            paths=sample["images"]+[sample["negative_image"]]
            report=process(root,paths,"run")
            self.assertEqual(inspect_report(root,"run"),report)
            self.assertEqual(report["status"],"review")
            self.assertEqual(report["review_required"],[3])
            self.assertEqual(report["layers"][2]["alignment"]["mirrored"],True)
            self.assertNotIn("aligned_png",report["layers"][3])
            project,raws=read_project(root/report["project"])
            for p,(_,raw) in zip(paths,raws):
                self.assertEqual(hashlib.sha256((root/p).read_bytes()).digest(),hashlib.sha256(raw).digest())
            self.assertFalse(project["layers"][3]["registered"])
            self.assertFalse(project["layers"][3]["closed"])
            kept=[{"x":100,"y":80,"dx":0,"dy":0},{"x":620,"y":93,"dx":7,"dy":15},{"x":630,"y":418,"dx":0,"dy":0}]
            project["layers"][0].update(nodes=kept,closed=True)
            project["layers"][1].update(matrix=[1,0,0,1,3,7],registered=True)
            project["vias"]=[{"id":"manual","label":"V001","x":142,"y":151,"visible":True}]
            encode_project(root/"user-edited.rtproject",project,[r for _,r in raws],["image/png"]*4)
            copied=process(root,[],"copy",base_project="user-edited.rtproject")
            resumed,_=read_project(root/copied["project"])
            self.assertEqual(resumed["layers"][0]["nodes"],kept)
            self.assertEqual(resumed["layers"][1]["matrix"],[1,0,0,1,3,7])
            self.assertEqual(resumed["vias"],project["vias"])
            self.assertNotEqual(resumed["id"],project["id"])
            with self.assertRaises(ValueError):
                process(root,paths,"run")
            self.assertEqual(inspect_report(root,"run"),report)

    def test_workspace_path_rules(self):
        with tempfile.TemporaryDirectory(prefix="reverse-agent-") as tmp:
            root=Path(tmp)
            for bad in ("../elsewhere","x/../../escape",r"C:\Windows",r"\outside",r"C:relative",".git/config","a:stream"):
                with self.subTest(bad=bad),self.assertRaises(ValueError):
                    scoped(root,bad)
            self.assertEqual(scoped(root,"photos/board.png"),root.resolve()/"photos"/"board.png")

if __name__=="__main__":
    unittest.main()
