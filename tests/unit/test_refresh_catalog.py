"""Unit tests for scripts/refresh-catalog.py: the catalogue is checked, merged
with the local additions and replaced in one step."""
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[2] / "scripts" / "refresh-catalog.py"


def skin(prefab, name="x"):
    return {"prefab": prefab, "names": {"EN": name}, "bg": "3"}


def ship(name, *skins):
    return {"names": {"EN": name}, "skins": list(skins)}


OLD = {"1": ship("Laffey", skin("lafei_4", "White Rabbit"))}
REMOTE = {"1": ship("Laffey", skin("lafei", "Laffey"), skin("lafei_4", "White Rabbit")), "2": ship("Z23", skin("z23"))}


class Refresh(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.dir = Path(folder.name)
        self.catalog = self.dir / "l2d_mapping.json"

    def refresh(self, remote, *args, extra=None, old=OLD):
        for name, data in (("l2d_mapping.json", old), ("l2d_extra.json", extra), ("remote.json", remote)):
            if data is not None:
                (self.dir / name).write_text(data if isinstance(data, str) else json.dumps(data), encoding="utf-8")
        return subprocess.run([sys.executable, SCRIPT, "--source", self.dir / "remote.json", "--data", self.dir, *args],
                              capture_output=True, text=True)

    def read(self):
        return json.loads(self.catalog.read_text(encoding="utf-8"))

    def test_takes_the_new_catalogue_and_names_what_is_new(self):
        done = self.refresh(REMOTE)
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertEqual(self.read(), REMOTE)
        self.assertEqual([line.split()[:2] for line in done.stdout.splitlines()][:2], [["new", "lafei"], ["new", "z23"]])
        self.assertEqual(sorted(p.name for p in self.dir.iterdir()), ["l2d_mapping.json", "remote.json"])

    def test_first_run_without_a_catalogue(self):
        self.assertEqual(self.refresh(REMOTE, old=None).returncode, 0)
        self.assertEqual(self.read(), REMOTE)

    def test_merges_the_local_additions_and_the_source_wins(self):
        extra = {"2": ship("Z23", skin("z23", "ours"), skin("z23_9")), "3": ship("Albion", skin("aerbien_5"))}
        done = self.refresh(REMOTE, extra=extra)
        self.assertEqual(done.returncode, 0, done.stderr)
        merged = self.read()
        self.assertEqual([s["prefab"] for s in merged["2"]["skins"]], ["z23", "z23_9"])
        self.assertEqual(merged["2"]["skins"][0]["names"]["EN"], "x")
        self.assertEqual(merged["3"], extra["3"])

    def test_wrong_shapes_change_nothing(self):
        for remote in ("<html>", [], {}, {"1": {"names": {}}}, {"1": ship("x", skin("../../etc"))},
                       {"1": ship("x", skin(7))}, {"1": ship("x", "lafei")}):
            with self.subTest(remote=remote):
                self.assertNotEqual(self.refresh(remote).returncode, 0)
                self.assertEqual(self.read(), OLD)

    def test_a_catalogue_that_lost_most_skins_is_refused(self):
        old = {"1": ship("x", *map(skin, "abcde"))}
        self.assertNotEqual(self.refresh({"1": ship("x", skin("a"))}, old=old).returncode, 0)
        self.assertEqual(self.read(), old)

    def test_damaged_additions_stop_the_refresh(self):
        self.assertNotEqual(self.refresh(REMOTE, extra="{").returncode, 0)
        self.assertEqual(self.read(), OLD)

    def test_dry_run_writes_nothing(self):
        done = self.refresh(REMOTE, "--dry-run")
        self.assertIn("z23", done.stdout)
        self.assertEqual(self.read(), OLD)

    def test_a_catalogue_that_is_a_link_stays_one(self):
        real = self.dir / "real.json"
        real.write_text(json.dumps(OLD), encoding="utf-8")
        self.catalog.symlink_to(real)
        self.assertEqual(self.refresh(REMOTE, old=None).returncode, 0)
        self.assertTrue(self.catalog.is_symlink())
        self.assertEqual(json.loads(real.read_text(encoding="utf-8")), REMOTE)


if __name__ == "__main__":
    unittest.main()
