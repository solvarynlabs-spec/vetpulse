"""Unit tests of the station JSON mapping. Run: python backend/tests/test_station.py"""
import copy
import importlib.util
import os
import unittest

_p = os.path.join(os.path.dirname(__file__), "..", "app", "station.py")
_spec = importlib.util.spec_from_file_location("station", _p)
station = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(station)

# document produced by the ESP32-C3 firmware (main.cpp, route /info)
DOC = {
    "device": "c3", "recorded_at": "2026-12-12T14:23:45+01:00", "id": 42, "uptime_s": 3600,
    "sensors": {
        "mlx90614": {"status": "ok", "ambient_c": 24.51, "object_c": 37.82},
        "fsr": {"status": "ok", "pressure_kpa": 1.85, "pressed": True, "valid_sensors": 4, "estimated": False},
        "gps": {"status": "fix", "valid": True, "latitude": 36.7525, "longitude": 3.0421, "satellites": 8, "fix_age_s": 1.2},
        "battery": {"status": "ok", "pin": 5, "voltage_v": 4.05, "percent": 78, "charging": False},
        "ad8232": {"signal_quality": "good", "electrodes": {"leads_off": False}, "rhythm": {"heart_rate_bpm": 72},
                   "recording": {"sample_rate_hz": 250, "samples": 500, "ecg_mv": [-0.012, 1.203] * 250}},
    },
}


class Station(unittest.TestCase):
    def setUp(self):
        self.d = copy.deepcopy(DOC)
        self.s = self.d["sensors"]

    def test_nominal(self):
        self.assertTrue(station.is_station(self.d))
        self.assertEqual(station.station_to_reading(self.d), {"hr": 72, "temp_c": 37.82, "lat": 36.7525, "lng": 3.0421, "battery": 78})
        fs, uv = station.station_ecg(self.d)
        self.assertEqual((fs, len(uv), uv[:2]), (250, 500, [-12, 1203]))

    def test_empty_plate_is_not_an_animal(self):
        self.s["mlx90614"]["object_c"] = 19.4
        self.s["ad8232"].update(signal_quality="no_contact", rhythm={"heart_rate_bpm": None})
        r = station.station_to_reading(self.d)
        self.assertIsNone(r["hr"])
        self.assertIsNone(r["temp_c"])
        self.assertIsNone(station.station_ecg(self.d))

    def test_old_position_is_not_current(self):
        self.s["gps"].update(status="last_known", valid=False)
        self.assertIsNone(station.station_to_reading(self.d)["lat"])

    def test_broken_modules_and_bad_values(self):
        self.d["sensors"] = {"mlx90614": None, "battery": {"percent": True}, "ad8232": {"signal_quality": "good", "rhythm": {"heart_rate_bpm": float("nan")}, "recording": {"sample_rate_hz": 250, "ecg_mv": ["x"] * 200}}}
        self.assertEqual(set(station.station_to_reading(self.d).values()), {None})
        self.assertIsNone(station.station_ecg(self.d))

    def test_collar_packet_is_not_a_station(self):
        self.assertFalse(station.is_station({"hr": 62, "tp": 38.6}))


if __name__ == "__main__":
    unittest.main()
