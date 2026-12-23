"""Unit tests for wall/wall_config.py: every way out gives the same settings."""
import sys
import tempfile
import unittest
from contextlib import redirect_stderr
from io import StringIO
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "wall"))
from wall_config import load_config  # noqa: E402

DEFAULTS = (None, None, False, "fullscreen", 60)


class LoadConfig(unittest.TestCase):
    def load(self, text, cli=None):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "config.toml"
            if text is not None:
                path.write_text(text, encoding="utf-8")
            self.log = StringIO()
            with redirect_stderr(self.log):
                return load_config(cli, path)

    def test_no_file_gives_the_defaults(self):
        self.assertEqual(self.load(None), DEFAULTS)
        self.assertEqual(self.load(None, ["eDP-1"]), (["eDP-1"], *DEFAULTS[1:]))

    def test_a_file_that_is_not_toml_gives_the_defaults(self):
        self.assertEqual(self.load("[wall"), DEFAULTS)
        self.assertIn("error reading config", self.log.getvalue())

    def test_reads_every_setting(self):
        text = '[wall]\noutputs = ["DP-1"]\nmodel = "antu_2"\nmirror = true\npause_mode = "never"\nfps = 30\n'
        self.assertEqual(self.load(text), (["DP-1"], "antu_2", True, "never", 30))
        self.assertEqual(self.load(text, ["eDP-1"])[0], ["eDP-1"])  # the command line wins

    def test_bad_values_are_reported_and_ignored(self):
        text = 'extra = 1\n[wall]\nmodel = "../x"\nmirror = "yes"\npause_mode = "often"\nfps = 144\n'
        self.assertEqual(self.load(text), DEFAULTS)
        for word in ("extra", "../x", "'yes'"):
            self.assertIn(word, self.log.getvalue())


if __name__ == "__main__":
    unittest.main()
