"""python plans_e2e.py <api> <fake provider> [open] - same test server as billing_e2e.py. With "open" the server has no payment key: nothing is limited."""
import secrets, sys
import httpx

B, P, OPEN = sys.argv[1], sys.argv[2], sys.argv[3:] == ["open"]
pwd = secrets.token_urlsafe(12) + "aA1!"


def ok(label, cond):
    print(("ok   " if cond else "FAIL ") + label)
    if not cond: sys.exit(1)


def person(role="breeder"):
    r = httpx.post(B + "/auth/register", json={"name": "Test", "email": f"t{secrets.token_hex(5)}@example.com", "password": pwd, "role": role}); r.raise_for_status()
    c = httpx.Client(base_url=B, timeout=60, headers={"Authorization": "Bearer " + r.json()["token"]}); c.uid = r.json()["user"]["id"]; c.n = secrets.token_hex(3)
    return c


def farm(c, i): return c.put(f"/farms/f{i}-{c.n}", json={"name": "F", "wilaya": "Sétif", "lat": 36.1, "lng": 5.4, "types": ["sheep"], "buildings": []}).status_code
def animal(c, i): return c.put(f"/animals/a{i}-{c.n}", json={"farmId": f"f0-{c.n}", "tag": f"T{i}", "name": "N", "species": "sheep", "breed": "B", "sex": "F", "birthDate": "2023-02-01"}).status_code
def device(c, d, a):
    c.put(f"/devices/d{d}-{c.n}", json={"name": "S"}); return c.put(f"/devices/d{d}-{c.n}/pair", json={"animalId": f"a{a}-{c.n}"}).status_code
def chat(c): return c.post("/assistant/chat", json={"message": "x"}).status_code
def photo(c): return c.post("/cv/health", files={"file": ("x.jpg", b"not an image")}).status_code
def buy(c, plan):
    i = c.post("/billing/checkout", json={"plan": plan}).json()["url"].rsplit("/", 1)[1]; httpx.get(f"{P}/set/{i}/paid"); return c.get("/billing").json()["plan"]


a, vet = person(), person("vet")
ok("first farm", farm(a, 0) == 200)
ok("10 animals", {animal(a, i) for i in range(10)} == {200})
if OPEN:
    ok("no payment key: no limit at all", a.get("/billing").json()["limited"] is False and animal(a, 10) == 200 and farm(a, 1) == 200 and chat(a) != 402 and photo(a) != 402
       and {device(a, i, i) for i in range(4)} == {200} and a.put(f"/me/vets/{vet.uid}").status_code == 200)
    sys.exit(0)
ok("limited", a.get("/billing").json()["limited"] is True and vet.get("/billing").json()["limited"] is False)
ok("the 11th is refused, the others can still be edited", animal(a, 10) == 402 and animal(a, 3) == 200)
ok("archiving makes room", a.put(f"/animals/a0-{a.n}/archive", json={"archived": True}).status_code == 200 and animal(a, 10) == 200)
ok("and cannot be used to pass the limit", a.put(f"/animals/a0-{a.n}/archive", json={"archived": False}).status_code == 402)
ok("2 devices, not 3", [device(a, i, i + 1) for i in range(3)] == [200, 200, 402])
ok("a device can change animal or be replaced", device(a, 0, 5) == 200 and device(a, 7, 5) == 200)
ok("one farm", farm(a, 1) == 402 and farm(a, 0) == 200)
ok("assistant, analysis, photos, vet: not in the free plan", [chat(a), a.get(f"/ai/analyze/a3-{a.n}").status_code, photo(a), a.put(f"/me/vets/{vet.uid}").status_code] == [402] * 4)
ok("readings and fire alerts always work", a.post("/telemetry", json={"animal_id": f"a3-{a.n}", "hr": 80}).status_code == 202
   and a.post("/fires", json={"id": "x" + a.n, "farmId": f"f0-{a.n}", "date": "2026-01-01T00:00:00Z", "lat": 36, "lng": 5}).status_code == 201)
ok("vets are not limited", chat(vet) != 402 and photo(vet) != 402)
ok("pro", buy(a, "pro") == "pro" and animal(a, 11) == 200 and device(a, 3, 6) == 200 and chat(a) != 402 and photo(a) != 402 and a.put(f"/me/vets/{vet.uid}").status_code == 200 and farm(a, 1) == 402)
ok("cooperative: several farms", buy(a, "coop") == "coop" and farm(a, 1) == 200 and farm(a, 2) == 200)
print("all good")
