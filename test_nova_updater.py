import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import nova_updater as updater


class UpdaterTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name).resolve()
        self.state = self.root / "state.json"
        (self.root / "manifest.json").write_text(json.dumps({"manifest_version": 3, "name": "Nova", "version": "2.1.0"}))
        (self.root / "background.js").write_bytes(b"old")
        self.config = {"root": str(self.root), "baseline": updater.snapshot(self.root)}
        self.payload = b"new"
        self.manifest = {"manifest_version": 3, "name": "Nova", "version": "2.2.0"}
        self.remote = ("a" * 40, {"background.js": updater.git_blob(self.payload)},
                       self.manifest, self.manifest, ["background.js"])

    def update(self, **options):
        request = {"op": "update", "sha": "a" * 40, **options}
        with patch.object(updater, "inspect_remote", return_value=self.remote), \
             patch.object(updater, "remote_file", return_value=self.payload):
            return updater.install_update(self.config, self.state, request)

    def test_update_and_baseline(self):
        self.assertTrue(self.update()["updated"])
        self.assertEqual((self.root / "background.js").read_bytes(), b"new")
        self.assertEqual(json.loads(self.state.read_text())["baseline"]["background.js"], updater.digest(b"new"))

    def test_local_changes_preserved(self):
        (self.root / "background.js").write_bytes(b"local edit")
        with self.assertRaisesRegex(ValueError, "تعديلات محلية"):
            self.update()
        self.assertEqual((self.root / "background.js").read_bytes(), b"local edit")

    def test_changed_revision_and_permissions(self):
        with self.assertRaisesRegex(ValueError, "تغير الإصدار"):
            self.update(sha="b" * 40)
        self.remote = (*self.remote[:3], {"permissions": ["tabs"]}, self.remote[4])
        with self.assertRaisesRegex(ValueError, "صلاحيات"):
            self.update()
        self.assertTrue(self.update(allowPermissionChanges=True)["updated"])

    def test_rollback_on_state_failure(self):
        with patch.object(updater, "save_json", side_effect=OSError("disk full")):
            with self.assertRaises(OSError):
                self.update()
        self.assertEqual((self.root / "background.js").read_bytes(), b"old")

    def test_path_validation(self):
        for name in ("../background.js", "/tmp/test.js", "icons/../test.png", "x/test.js"):
            self.assertFalse(updater.managed(name))
        (self.root / "evil.js").symlink_to(self.root / "background.js")
        with self.assertRaises(ValueError):
            updater.safe_path(self.root, "evil.js")

    def test_blob_hash(self):
        self.assertEqual(updater.git_blob(b"hello\n"), "ce013625030ba8dba906f756967f9e9ca394464a")

    def test_remote_integrity(self):
        with patch.object(updater, "fetch", return_value=b"tampered"):
            with self.assertRaisesRegex(ValueError, "سلامة"):
                updater.remote_file("a" * 40, "background.js", updater.git_blob(b"expected"))


if __name__ == "__main__":
    unittest.main()
