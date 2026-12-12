"""python backend/tests/share_e2e.py http://127.0.0.1:8020 — against an EMPTY test server: it creates throw-away accounts."""
import datetime as dt, secrets, sys
import httpx

B = sys.argv[1]
run, pwd = secrets.token_hex(3), secrets.token_urlsafe(12) + "aA1!"
now = lambda: dt.datetime.now(dt.UTC).isoformat()


def account(role, name):
    r = httpx.post(B + "/auth/register", json={"name": name, "email": f"{name.lower()}-{run}@example.com", "phone": "0550000000", "password": pwd, "role": role})
    r.raise_for_status(); j = r.json()
    c = httpx.Client(base_url=B, headers={"Authorization": "Bearer " + j["token"]}); c.uid = j["user"]["id"]
    return c


def ok(label, cond):
    print(("ok   " if cond else "FAIL ") + label)
    if not cond: sys.exit(1)


amine, other, vet, vet2 = account("breeder", "Amine"), account("breeder", "Other"), account("vet", "Drvet"), account("vet", "Drtwo")
F, A, X = f"farm-{run}", f"an-{run}", f"an2-{run}"
farm = {"name": "Ferme", "wilaya": "Sétif", "lat": 36.1, "lng": 5.4, "areaHa": 3, "types": ["sheep"], "buildings": []}
ok("no farm yet: cannot link", amine.put(f"/me/vets/{vet.uid}").status_code == 409)
ok("farm", amine.put(f"/farms/{F}", json=farm).is_success and other.put(f"/farms/o{F}", json=farm).is_success)
ewe = {"id": A, "farmId": F, "tag": "T1", "name": "Naja", "species": "sheep", "breed": "Ouled Djellal", "sex": "F", "birthDate": "2023-02-01T00:00:00.000Z", "weightKg": 60, "photo": "asset:sheep",
       "allergies": ["iode"], "vaccinations": [{"id": "v1", "name": "Brucellose", "date": now()}], "treatments": [], "history": [], "reproduction": {"status": "pregnant"}, "createdAt": now()}
ok("animal", amine.put(f"/animals/{A}", json=ewe).is_success)
st = "TESTST-" + run
ok("station", amine.put(f"/devices/{st}", json={"name": "S", "model": "VP-Station", "mac": st}).is_success and amine.put(f"/devices/{st}/pair", json={"animalId": A}).is_success)

s = vet.get("/shared").json()
ok("vet sees nothing before being chosen", not s["animals"] and not s["farms"] and not s["people"])
ok("unchosen vet cannot edit", vet.put(f"/animals/{A}", json=ewe).status_code == 403 and vet.post("/fires", json={"id": "f", "farmId": F, "date": now(), "lat": 1, "lng": 1}).status_code == 403)
ok("unchosen vet cannot write first", vet.post("/messages", json={"id": "m0-" + run, "to": amine.uid, "text": "x"}).status_code == 403)
ok("a breeder is not a vet", amine.put(f"/me/vets/{other.uid}").status_code == 404 and vet.put(f"/me/vets/{vet2.uid}").status_code == 403)
ok("link", amine.put(f"/me/vets/{vet.uid}").is_success and [v["id"] for v in amine.get("/me/vets").json()] == [vet.uid])

ok("reading", amine.post("/telemetry", json={"animal_id": A, "hr": 130, "temp_c": 41.2}).status_code == 202)
fire = {"id": "al-fire-" + run, "animalId": f"farm:{F}", "farmId": F, "date": now(), "level": "critical", "param": "fire", "value": "90 %", "message": "alert.msg.fire", "evidence": "e", "action": "a", "photo": "data:image/jpeg;base64,AAAA"}
heat = {**fire, "id": "al-heat-" + run, "animalId": A, "param": "estrus", "level": "watch"}
twin = {**fire, "id": "al-temp-" + run, "animalId": A, "param": "temp"}
ok("breeder's alerts", amine.post(f"/farms/{F}/alerts", json=fire).is_success and amine.post(f"/farms/{F}/alerts", json=heat).is_success)
ok("same alert as the server's: kept once", amine.post(f"/farms/{F}/alerts", json=twin).json().get("known") is True)
ok("someone else cannot post alerts", other.post(f"/farms/{F}/alerts", json=fire).status_code == 403 and vet.post(f"/farms/{F}/alerts", json=fire).status_code == 403)

s = vet.get("/shared").json()
a = s["animals"][0]
ok("vet: animal with its file", a["name"] == "Naja" and a["vaccinations"][0]["name"] == "Brucellose" and a["deviceId"] == st and a["photo"] == "asset:sheep" and a["reproduction"]["status"] == "pregnant")
ok("vet: farm, station, breeder", s["farms"][0]["types"] == ["sheep"] and s["devices"][0]["animalId"] == A and s["people"][0]["id"] == amine.uid and "email" not in s["people"][0])
ok("vet: alerts of the station and of the app", {x["param"] for x in s["alerts"]} == {"temp", "hr", "fire", "estrus"} and all(x["evidence"] for x in s["alerts"]))
ok("vet: live reading and history", vet.get("/telemetry/latest").json()[0]["reading"]["hr"] == 130 and len(vet.get(f"/animals/{A}/telemetry").json()) == 1)
ok("unchanged: short answer", vet.get("/shared", params={"v": s["v"]}).json() == {"same": True, "v": s["v"]})
ok("others see nothing", not vet2.get("/shared").json()["animals"] and not other.get("/shared").json()["people"] and vet2.get(f"/animals/{A}/telemetry").status_code == 403)

ok("second farm is shared too", amine.put(f"/farms/b{F}", json=farm).is_success and len(vet.get("/shared").json()["farms"]) == 2)
ok("vet adds a treatment", vet.put(f"/animals/{A}", json={**ewe, "treatments": [{"id": "t1", "drug": "X"}]}).is_success)
ok("vet cannot create animals", vet.put(f"/animals/{X}", json={**ewe, "id": X, "tag": "T2"}).status_code == 403)
ok("other breeder cannot take the animal", other.put(f"/animals/{A}", json={**ewe, "farmId": f"o{F}"}).status_code == 403)
ok("consultation", vet.put("/consultations/c" + run, json={"animalId": A, "date": now(), "reason": "fièvre", "prescriptions": [{"drug": "X"}]}).is_success)
b = amine.get("/shared").json()
ok("breeder gets the treatment and consultation", b["animals"][0]["treatments"][0]["id"] == "t1" and b["consultations"][0]["reason"] == "fièvre" and b["vetIds"] == [vet.uid] and "alerts" not in b)

ok("messages both ways", amine.post("/messages", json={"id": "m1-" + run, "to": vet.uid, "text": "Bonjour", "image": "data:image/jpeg;base64,AAAA"}).is_success and vet.post("/messages", json={"id": "m2-" + run, "to": amine.uid, "text": "Oui"}).is_success)
amine.post("/messages", json={"id": "m1-" + run, "to": vet.uid, "text": "Bonjour"})  # resent by the queue
m = vet.get("/shared").json()["messages"]
ok("received once, in order", [(x["from"], x["to"], x["text"]) for x in m] == [(amine.uid, vet.uid, "Bonjour"), (vet.uid, amine.uid, "Oui")] and m[0]["image"])
ok("private", not vet2.get("/shared").json()["messages"] and other.post("/messages", json={"id": "m9-" + run, "to": amine.uid, "text": "x"}).status_code == 404)

ok("removed", amine.delete(f"/me/vets/{vet.uid}").is_success)
s = vet.get("/shared").json()
ok("vet sees the herd no more", not s["animals"] and not s["farms"] and not s["alerts"] and not s["devices"] and vet.get("/telemetry/latest").json() == [] and vet.get(f"/animals/{A}/telemetry").status_code == 403)
print("ALL OK")
