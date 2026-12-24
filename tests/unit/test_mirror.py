"""Unit tests for wall/mirror.py: presses on a mirrored monitor."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "wall"))
from mirror import MirrorPointer, cover_source_point  # noqa: E402

FULL_HD = (1920, 1080)
ULTRAWIDE = (2560, 1080)


class CoverSourcePoint(unittest.TestCase):
    def test_wider_mirror_cuts_top_and_bottom(self):
        # 1920x1080 fills 2560x1080 at 4/3, so 180 px are cut above and below
        for point, want in [((0, 0), (0, 135)), ((1280, 540), (960, 540)),
                            ((2560, 1080), (1920, 945)), ((640, 0), (480, 135))]:
            got = cover_source_point(*point, ULTRAWIDE, FULL_HD)
            self.assertAlmostEqual(got[0], want[0])
            self.assertAlmostEqual(got[1], want[1])

    def test_narrower_mirror_cuts_the_sides(self):
        x, y = cover_source_point(0, 0, FULL_HD, ULTRAWIDE)
        self.assertAlmostEqual(x, 320)
        self.assertAlmostEqual(y, 0)

    def test_same_shape_only_scales(self):
        self.assertEqual(cover_source_point(640, 360, (1280, 720), FULL_HD), (960, 540))

    def test_unknown_size_gives_nothing(self):
        self.assertIsNone(cover_source_point(1, 1, (0, 0), FULL_HD))
        self.assertIsNone(cover_source_point(1, 1, FULL_HD, (0, 0)))


class Pointer(unittest.TestCase):
    def setUp(self):
        self.sent = []
        self.pointer = MirrorPointer(lambda *event: self.sent.append(event), lambda x, y: (x / 2, y / 2))

    def test_forwards_the_whole_press(self):
        self.pointer.press(10, 20)
        self.pointer.move(30, 20)
        self.pointer.release(30, 40)
        self.assertEqual(self.sent, [("down", 5, 10), ("move", 15, 10), ("up", 15, 20)])

    def test_a_cancelled_press_ends_once(self):
        self.pointer.press(10, 20)
        self.pointer.cancel()
        self.pointer.release(10, 20)  # GTK still ends the gesture
        self.pointer.move(50, 50)
        self.assertEqual(self.sent, [("down", 5, 10), ("cancel", 5, 10)])

    def test_nothing_is_sent_without_a_size(self):
        pointer = MirrorPointer(lambda *event: self.sent.append(event), lambda x, y: None)
        pointer.press(1, 1)
        pointer.release(1, 1)
        self.assertEqual(self.sent, [])


if __name__ == "__main__":
    unittest.main()
