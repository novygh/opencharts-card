import json
import pathlib
import subprocess
import sys
import tempfile
import unittest
import importlib.util
spec = importlib.util.spec_from_file_location("migrate", "tools/migrate.py")
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

class MigrationTests(unittest.TestCase):
    def test_pinned_upstream_exact_change(self):
        raw = pathlib.Path("test/fixtures/upstream-v2.2.4/ui-lovelace.yaml").read_bytes()
        out, r = m.analyze(raw)
        self.assertEqual(r["changed"], 51)
        self.assertEqual(r["status"], "ready")
        self.assertEqual(out.replace(m.NEW.encode(), m.OLD.encode()), raw)
        self.assertTrue(any("Duplicate mapping key" in w["reason"] for w in r["warnings"]))
    def test_preserves_comments_quoted_types_and_script(self):
        raw = b"# custom:apexcharts-card\r\nviews:\r\n  - cards:\r\n      - type: 'custom:apexcharts-card' # keep\r\n        transform: |\r\n          return 'custom:apexcharts-card';\r\n      - type: custom:opencharts-card\r\n"
        out, r = m.analyze(raw)
        self.assertEqual(r["changed"], 1)
        self.assertEqual(out, raw.replace(b"type: 'custom:apexcharts-card'", b"type: 'custom:opencharts-card'"))
    def test_json_storage_wrapper(self):
        raw = b'{"version":1,"data":{"config":{"views":[{"cards":[{"type":"custom:apexcharts-card","series":[{"entity":"sensor.x"}]}]}]}}}'
        out, r = m.analyze(raw)
        self.assertEqual(r["changed"], 1)
        self.assertEqual(out, raw.replace(b'"type":"custom:apexcharts-card"', b'"type":"custom:opencharts-card"'))
        self.assertEqual(json.loads(out)["data"]["config"]["views"][0]["cards"][0]["series"], [{"entity":"sensor.x"}])
    def test_anchors_and_duplicate_types_block(self):
        for raw in [b"card: {type: &kind custom:apexcharts-card}\nother: *kind\n", b"type: custom:apexcharts-card\ntype: entities\n", b"card: &c {type: custom:apexcharts-card}\nother: *c\n"]:
            out, r = m.analyze(raw)
            self.assertEqual(r["status"], "blocked")
            self.assertEqual(out, raw)
    def test_include_and_dynamic_warn(self):
        raw = b"views: !include views.yaml\ncard: {type: '${custom:apexcharts-card}'}\n"
        out, r = m.analyze(raw)
        self.assertEqual(r["changed"], 0)
        self.assertEqual(len(r["warnings"]), 2)
        self.assertEqual(out, raw)
    def test_cli_dry_run_and_copy_no_overwrite(self):
        with tempfile.TemporaryDirectory() as d:
            src = pathlib.Path(d) / "original.yaml"
            dest = pathlib.Path(d) / "copy.yaml"
            raw = b"type: custom:apexcharts-card\n"
            src.write_bytes(raw)
            def run(*args):
                return subprocess.run([sys.executable, "tools/migrate.py", str(src), *args], capture_output=True, text=True)
            a = run()
            self.assertEqual(a.returncode, 0)
            self.assertEqual(json.loads(a.stdout)["changed"], 1)
            self.assertFalse(dest.exists())
            b = run("--output", str(dest))
            self.assertEqual(b.returncode, 0)
            self.assertEqual(dest.read_bytes(), b"type: custom:opencharts-card\n")
            self.assertEqual(run("--output", str(dest)).returncode, 2)
            self.assertEqual(run("--output", str(src)).returncode, 2)
            self.assertEqual(src.read_bytes(), raw)
    def test_copy_integrity_and_symlink_refusal(self):
        with tempfile.TemporaryDirectory() as d:
            root = pathlib.Path(d)
            source = root / "source.yaml"
            source.write_bytes(b"\xef\xbb\xbf# original\r\ncard: {type: custom:apexcharts-card}\r\n")
            raw = source.read_bytes()
            out, report = m.analyze(raw)
            self.assertEqual(report["source_sha256"], m.digest(raw))
            self.assertEqual(report["result_sha256"], m.digest(out))
            self.assertEqual(out, raw.replace(m.OLD.encode(), m.NEW.encode()))
            copy = root / "copy.yaml"
            m.write_new_file(copy, out)
            self.assertEqual(copy.read_bytes(), out)
            link = root / "linked.yaml"
            link.symlink_to(source)
            with self.assertRaises(FileExistsError):
                m.write_new_file(link, out)
            self.assertEqual(source.read_bytes(), raw)

    def test_idempotent(self):
        raw = b"type: custom:opencharts-card\n"
        out, r = m.analyze(raw)
        self.assertEqual(r["changed"], 0)
        self.assertEqual(out, raw)

if __name__ == "__main__":
    unittest.main()
