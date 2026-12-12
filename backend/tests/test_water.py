"""Unit tests for the water-bowl analysis. Run: python -m unittest discover -s tests (from backend/)."""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "app"))
import water  # noqa: E402

S = 15_000  # one reading every 15 s


def series(*levels: tuple[float, int], jitter: float = 0.0):
    pts, t = [], 0
    for g, n in levels:
        for i in range(n):
            pts.append((t, g + (jitter if i % 2 else -jitter)))
            t += S
    return pts


class WaterTest(unittest.TestCase):
    def kinds(self, pts):
        return [e["type"] for e in water.analyze(pts).events]

    def test_small_oscillation_is_ignored(self):
        self.assertEqual(self.kinds(series((500, 20), jitter=4)), [])

    def test_stable_drop_then_refill(self):
        pts = series((500, 8), (503, 4), (497, 4), (450, 8), (600, 8))
        self.assertEqual(self.kinds(pts), ["drop", "refill"])
        s = water.summary(pts, now_ms=pts[-1][0])
        self.assertEqual(s["dropG"], 50.0)
        self.assertEqual(s["refills"], 1)
        self.assertEqual(s["currentG"], 600.0)

    def test_refill_is_not_a_drop(self):
        s = water.summary(series((450, 8), (600, 8)), now_ms=3_600_000)
        self.assertEqual(s["dropG"], 0)

    def test_bowl_removed_and_put_back_is_not_counted(self):
        pts = series((500, 8), (0, 6), (500, 8))
        self.assertEqual(self.kinds(pts), ["removed", "returned"])
        self.assertEqual(water.summary(pts, now_ms=3_600_000)["dropG"], 0)

    def test_removed_and_refilled(self):
        self.assertEqual(self.kinds(series((420, 8), (2, 6), (650, 8))), ["removed", "returned", "refill"])

    def test_lower_after_removal_is_uncertain_not_counted(self):
        pts = series((500, 8), (0, 6), (430, 8))
        self.assertIn("uncertain", self.kinds(pts))
        self.assertEqual(water.summary(pts, now_ms=3_600_000)["dropG"], 0)

    def test_slow_sips_accumulate(self):
        pts = series(*[(500 - 4 * i, 6) for i in range(10)])  # 4 g steps, each under the noise threshold
        s = water.summary(pts, now_ms=3_600_000)
        self.assertGreaterEqual(s["dropG"], 20)  # 36 g of drift: whole 12 g steps are counted, the tail under the threshold waits

    def test_single_spike_is_ignored(self):
        pts = series((500, 10))
        pts[5] = (pts[5][0], 900)
        self.assertEqual(self.kinds(pts), [])

    def test_empty(self):
        s = water.summary([], now_ms=0)
        self.assertIsNone(s["currentG"])
        self.assertEqual(s["events"], [])


if __name__ == "__main__":
    unittest.main()
