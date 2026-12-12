"""Development simulator for the water-bowl scale.

It behaves like the ESP32: same endpoint (POST /scales/ingest), same headers, same JSON, same
measurement ids and the same "resend until acknowledged" queue. It only works with a scale created
with --simulated, whose readings the server stores as source='sim' (never mixed with a real scale).

Scenario "demo" (one measurement every --every seconds, default 3 s so the demo takes ~2 minutes):
  500 g with a small oscillation (ignored) -> stable drop to 450 g -> bowl lifted and put back
  (not counted) -> refill to 600 g (not counted as a drop).

  python tools/scale_simulator.py backend/.scales/sim-xxxx.json
  python tools/scale_simulator.py backend/.scales/sim-xxxx.json --every 15 --loop
"""
from __future__ import annotations

import argparse
import json
import random
import time
import urllib.error
import urllib.request

DEMO = [  # (grams, number of measurements, jitter)
    (500, 10, 3),    # full bowl, small oscillation: ignored
    (450, 10, 2),    # stable drop of 50 g: "Eau en moins dans le bol"
    (0, 4, 1),       # bowl lifted
    (450, 6, 2),     # put back: not counted
    (600, 12, 2),    # refill: not a drop
]


def post(cfg: dict, batch: list[dict]) -> dict:
    body = json.dumps({"device_id": cfg["device_id"], "fw": "sim-1.0.0", "measurements": batch}).encode()
    req = urllib.request.Request(cfg["api"].rstrip("/") + "/scales/ingest", data=body, method="POST",
                                 headers={"Content-Type": "application/json", "X-Device-Id": cfg["device_id"], "X-Device-Secret": cfg["secret"]})
    with urllib.request.urlopen(req, timeout=10) as r:
        return json.loads(r.read())


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("config", help="backend/.scales/<id>.json written by provision_scale.py --simulated")
    ap.add_argument("--every", type=float, default=3.0, help="seconds between measurements")
    ap.add_argument("--loop", action="store_true", help="repeat the scenario")
    a = ap.parse_args()
    cfg = json.load(open(a.config, encoding="utf-8"))
    if not cfg.get("simulated"):
        raise SystemExit("This file is not a simulated scale.")
    boot = int(time.time()) % 1_000_000
    seq, queue = 0, []
    while True:
        for grams, n, jitter in DEMO:
            for _ in range(n):
                seq += 1
                queue.append({"measurement_id": f"b{boot}-{seq}", "grams": round(grams + random.uniform(-jitter, jitter), 1), "ts": int(time.time() * 1000)})
                try:
                    res = post(cfg, queue[:20])
                    done = set(res["accepted"]) | set(res["duplicate"]) | {r["measurement_id"] for r in res["rejected"]}
                    queue = [m for m in queue if m["measurement_id"] not in done]
                    print(f"{queue and 'backlog ' + str(len(queue)) or 'ok'}  {grams:>4} g  accepted={len(res['accepted'])} dup={len(res['duplicate'])}")
                except urllib.error.HTTPError as e:
                    raise SystemExit(f"server refused: HTTP {e.code} {e.read().decode()[:120]}") from None
                except OSError as e:
                    print(f"network error ({e}); {len(queue)} waiting")
                time.sleep(a.every)
        if not a.loop:
            break


if __name__ == "__main__":
    main()
