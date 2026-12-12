"""python backend/tests/test_stations_live.py (inside the api container: the module imports the database layer)"""
import os, sys, unittest
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from app.stations import Live, absorb, with_ecg


def doc(end, n=1000, q="good", peaks=()):
    return {"sensors": {"ad8232": {"signal_quality": q, "recording": {"sample_rate_hz": 250, "ecg_last_index": end, "ecg_mv": list(range(end - n, end)), "r_peaks_ms": [k * 4 for k in peaks]}}}}


class T(unittest.TestCase):
    def test_overlap_is_continuous(self):
        v = Live()
        for end in (1000, 1500, 2100, 3000):
            absorb(v, doc(end, peaks=(end - 100,)), 1)
        self.assertEqual(v.ecg, list(range(500, 3000)))  # 10 s kept
        self.assertEqual(v.peaks, [900, 1400, 2000, 2900])

    def test_hole_and_reboot_restart(self):
        v = Live(); absorb(v, doc(1000), 1); absorb(v, doc(3000), 2)
        self.assertEqual(v.ecg, list(range(2000, 3000)))
        absorb(v, doc(1000), 3)
        self.assertEqual(v.ecg, list(range(0, 1000)))

    def test_bad_signal_clears(self):
        v = Live(); absorb(v, doc(1000), 1); absorb(v, doc(1500, q="no_contact"), 2)
        self.assertEqual((v.ecg, v.end), ([], 1500))

    def test_document_rebuilt(self):
        v = Live(); absorb(v, doc(1000, peaks=(500,)), 1)
        r = with_ecg(v, [1, 2])["sensors"]["ad8232"]["recording"]
        self.assertEqual((r["ecg_mv"], r["samples"], r["r_peaks_ms"]), ([1, 2], 2, [2000.0]))


    def test_nearby(self):
        import asyncio, time
        from types import SimpleNamespace as N
        from fastapi import HTTPException
        from app.stations import LIVE, nearby
        me = N(headers={"cf-connecting-ip": "1.1.1.1"}, client=None)
        ask = lambda ip: asyncio.run(nearby(ip, me, {}))["code"]
        t = time.time()
        LIVE.update({"VP-A": Live(at=t, net="1.1.1.1", ip="192.168.1.5"), "VP-B": Live(at=t, net="2.2.2.2", ip="192.168.1.9"), "VP-C": Live(at=t - 60, net="1.1.1.1", ip="192.168.1.7")})
        self.assertEqual(ask("192.168.1.5"), "VP-A")
        for other in ("192.168.1.9", "192.168.1.7", "192.168.1.6"):  # another box, switched off, unknown
            with self.assertRaises(HTTPException): ask(other)
        LIVE["VP-D"] = Live(at=t, net="1.1.1.1")  # older firmware: does not say its address
        self.assertEqual(ask("192.168.1.8"), "VP-D")


unittest.main()
