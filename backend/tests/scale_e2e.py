"""End-to-end test of the water-bowl scale against a RUNNING server (docker compose up).

  python backend/tests/scale_e2e.py [--api http://localhost:8000] [--keep]

Creates two throw-away accounts (@example.com), checks ingest, duplicates, unauthorized devices,
validation, account separation and real/simulated separation, plays the demo scenario through
tools/scale_simulator.py (the same HTTP path as the ESP32), then deletes the test accounts.
This is a SIMULATION test: no ESP32 or HX711 is involved.
"""
from __future__ import annotations

import argparse
import json
import os
import random
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
API = "http://localhost:8000"
ok = 0


def call(method, path, body=None, tok=None, headers=None):
    h = {"Content-Type": "application/json", **({"Authorization": "Bearer " + tok} if tok else {}), **(headers or {})}
    req = urllib.request.Request(API + path, method=method, data=json.dumps(body).encode() if body is not None else None, headers=h)
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status, json.loads(r.read() or b"null")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()[:200]


def check(name, cond, detail=""):
    global ok
    if not cond:
        raise SystemExit(f"FAIL  {name}  {detail}")
    ok += 1
    print(f"ok    {name}")


def account(tag):
    n = random.randint(0, 10**8)
    email = f"scale-{tag}-{n}@example.com"
    s, r = call("POST", "/auth/register", {"name": f"Test {tag}", "email": email, "password": "testpass123", "role": "breeder"})
    assert s == 201, r
    tok = r["token"]
    call("PUT", f"/farms/f-sc{tag}{n}", {"name": f"Ferme {tag}", "wilaya": "Setif", "lat": 36.19, "lng": 5.41, "types": ["sheep"]}, tok)
    s, _ = call("PUT", f"/animals/a-sc{tag}{n}", {"farmId": f"f-sc{tag}{n}", "tag": f"DZ-SC{tag}{n}", "name": f"Brebis {tag}", "species": "sheep", "breed": "Ouled Djellal", "sex": "F", "birthDate": "2022-03-01"}, tok)
    assert s == 200
    return {"email": email, "tok": tok, "animal": f"a-sc{tag}{n}", "farm": f"f-sc{tag}{n}"}


def ingest(dev, secret, ms, device_id=None):
    return call("POST", "/scales/ingest", {"device_id": device_id or dev, "fw": "test", "measurements": ms}, headers={"X-Device-Id": dev, "X-Device-Secret": secret})


def main():
    global API
    ap = argparse.ArgumentParser()
    ap.add_argument("--api", default=API)
    ap.add_argument("--keep", action="store_true", help="keep the test accounts")
    a = ap.parse_args()
    API = a.api.rstrip("/")
    A, B = account("A"), account("B")
    try:
        # --- provisioning: one secret per device, returned once
        s, real = call("POST", "/scales", {"name": "Bol réel A"}, A["tok"])
        check("create real scale", s == 201 and real["secret"])
        s, other = call("POST", "/scales", {"name": "Bol B"}, B["tok"])
        check("each device gets its own secret", other["secret"] != real["secret"])
        s, lst = call("GET", "/scales", tok=A["tok"])
        check("list never returns a secret", "secret" not in json.dumps(lst).lower() and "hash" not in json.dumps(lst).lower())

        # --- ingest, duplicates, validation
        now = int(time.time() * 1000)
        batch = [{"measurement_id": f"b1-{i}", "grams": 500 + (i % 2), "ts": now - (10 - i) * 15000} for i in range(10)]
        s, r = ingest(real["id"], real["secret"], batch)
        check("ingest accepted", s == 200 and len(r["accepted"]) == 10, r)
        s, r = ingest(real["id"], real["secret"], batch[:5])
        check("resent measurements are duplicates", s == 200 and r["accepted"] == [] and len(r["duplicate"]) == 5, r)
        s, v = call("GET", f"/scales/{real['id']}/water", tok=A["tok"])
        check("duplicate not stored twice", sum(d["readings"] for d in v["history"]) == 10, v["history"][0])
        s, r = ingest(real["id"], "wrong-secret", batch)
        check("wrong secret -> 401", s == 401)
        s, r = ingest("scale-unknown", real["secret"], batch)
        check("unknown device -> 401", s == 401)
        s, r = ingest(real["id"], other["secret"], batch)
        check("another device's secret -> 401", s == 401)
        s, r = ingest(real["id"], real["secret"], batch, device_id="scale-other")
        check("device_id mismatch -> 400", s == 400)
        s, r = ingest(real["id"], real["secret"], [{"measurement_id": "b1-x1", "grams": "lots"}, {"measurement_id": "b1-x2", "grams": 1e9},
                                                    {"measurement_id": "bad id!", "grams": 400}, {"measurement_id": "b1-x3", "grams": 498, "age_ms": 1000}])
        check("invalid measurements rejected one by one", s == 200 and r["accepted"] == ["b1-x3"] and len(r["rejected"]) == 3, r)
        s, r = ingest(real["id"], real["secret"], [{"measurement_id": f"b9-{i}", "grams": 1} for i in range(61)])
        check("oversized batch -> 413", s == 413)

        # --- account separation
        s, lb = call("GET", "/scales", tok=B["tok"])
        check("B does not see A's scale", real["id"] not in [x["id"] for x in lb])
        s, _ = call("GET", f"/scales/{real['id']}/water", tok=B["tok"])
        check("B cannot read A's water data", s == 404)
        s, _ = call("PUT", f"/scales/{real['id']}/animal", {"animalId": B["animal"]}, B["tok"])
        check("B cannot attach A's scale", s == 404)
        s, _ = call("PUT", f"/scales/{real['id']}/animal", {"animalId": B["animal"]}, A["tok"])
        check("A cannot attach to B's animal", s == 404)
        s, r = call("PUT", f"/scales/{real['id']}/animal", {"animalId": A["animal"]}, A["tok"])
        check("A attaches own scale to own animal", s == 200 and r["animalId"] == A["animal"], r)

        # --- demo through the simulator (same HTTP path as the ESP32), simulated scale
        cfg = os.path.join(tempfile.mkdtemp(), "sim.json")
        env = {**os.environ, "VP_PASSWORD": "testpass123"}
        out = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "provision_scale.py"), "--api", API, "--email", A["email"], "--name", "Balance simulée", "--simulated", "--out", cfg],
                             env=env, capture_output=True, text=True, timeout=60)
        check("provision script creates a simulated scale without printing the secret", out.returncode == 0 and json.load(open(cfg))["secret"] not in out.stdout, out.stderr)
        sim = json.load(open(cfg))
        run = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "scale_simulator.py"), cfg, "--every", "0.15"], capture_output=True, text=True, timeout=120)
        check("simulator ran", run.returncode == 0, run.stderr[-300:])
        s, v = call("GET", f"/scales/{sim['device_id']}/water", tok=A["tok"])
        kinds = [e["type"] for e in v["summary"]["events"]]
        check("demo: source is simulated", v["source"] == "sim" and v["scale"]["simulated"])
        check("demo: oscillation ignored, drop, lift/put back, refill", kinds == ["drop", "removed", "returned", "refill"], kinds)
        check("demo: about 50 g less water counted", 44 <= v["summary"]["dropG"] <= 56, v["summary"]["dropG"])
        check("demo: refill not counted as a drop", v["summary"]["refills"] == 1)
        check("demo: current weight about 600 g", 594 <= v["summary"]["currentG"] <= 606, v["summary"]["currentG"])
        check("demo: chart points", len(v["points"]) == 42, len(v["points"]))
        s, vr = call("GET", f"/scales/{real['id']}/water", tok=A["tok"])
        check("real scale history has no simulated readings", vr["source"] == "real" and sum(d["readings"] for d in vr["history"]) == 11)
        s, lst = call("GET", "/scales", tok=A["tok"])
        check("A sees both scales, online, simulated flagged", {x["id"]: x["simulated"] for x in lst} == {real["id"]: False, sim["device_id"]: True} and all(x["online"] for x in lst))
        print(f"\n{ok} checks passed (simulation, no hardware).")
        if a.keep:
            print(f"kept: {A['email']} / testpass123  (simulated scale {sim['device_id']})")
    finally:
        if not a.keep:
            for u in (A, B):
                subprocess.run(["docker", "compose", "exec", "-T", "db", "psql", "-U", "vetpulse", "-d", "vetpulse", "-q", "-c",
                                f"DELETE FROM scales WHERE owner_id = (SELECT id FROM users WHERE email = '{u['email']}');"
                                f"DELETE FROM animals WHERE id = '{u['animal']}'; DELETE FROM farms WHERE id = '{u['farm']}';"
                                f"DELETE FROM users WHERE email = '{u['email']}';"], cwd=os.path.join(ROOT, "backend"), capture_output=True)


if __name__ == "__main__":
    main()
