"""python billing_e2e.py <api> <fake provider> - against an EMPTY test server started with CHARGILY_SECRET_KEY=test_sk_e2e
and CHARGILY_URL=<fake provider> (tests/fake_pay.py)."""
import concurrent.futures as cf, datetime as dt, hashlib, hmac, json, secrets, sys
import httpx

B, P = sys.argv[1], sys.argv[2]
pwd = secrets.token_urlsafe(12) + "aA1!"


def ok(label, cond):
    print(("ok   " if cond else "FAIL ") + label)
    if not cond: sys.exit(1)


def person():
    r = httpx.post(B + "/auth/register", json={"name": "Test", "email": f"t{secrets.token_hex(5)}@example.com", "password": pwd, "role": "breeder"}); r.raise_for_status()
    return httpx.Client(base_url=B, timeout=30, headers={"Authorization": "Bearer " + r.json()["token"]})


def hook(data, sk="test_sk_e2e"):
    raw = json.dumps({"entity": "event", "type": "checkout." + data["status"], "data": data}).encode()
    return httpx.post(B + "/billing/webhook", content=raw, headers={"signature": hmac.new(sk.encode(), raw, hashlib.sha256).hexdigest()}).status_code


def buy(c, plan="pro"): return c.post("/billing/checkout", json={"plan": plan}).json()["url"].rsplit("/", 1)[1]
def co(i, **k): return {**httpx.get(f"{P}/checkouts/{i}").json(), **k}
def days(c): return round((dt.datetime.fromisoformat(c.get("/billing").json()["until"]) - dt.datetime.now(dt.UTC)).total_seconds() / 86400, 2)


a, b = person(), person()
s = a.get("/billing").json()
ok("starts free, test mode", s == {"ready": True, "test": True, "plan": "free", "until": None, "last": None, "limited": True})
ok("needs an account", httpx.get(B + "/billing").status_code in (401, 403) and httpx.post(B + "/billing/checkout", json={"plan": "pro"}).status_code in (401, 403))
ok("unknown plan refused", a.post("/billing/checkout", json={"plan": "free"}).status_code == 422)
i = buy(a)
ok("price decided by the server", co(i)["amount"] == 2900 and co(i)["currency"] == "dzd")
ok("not paid: still free", a.get("/billing").json()["plan"] == "free")
ok("false signature refused", hook(co(i, status="paid"), "test_sk_other") == 403 and httpx.post(B + "/billing/webhook", content=b"{}").status_code == 403)
ok("wrong amount: no plan", hook(co(i, status="paid", amount=1)) == 200 and a.get("/billing").json()["plan"] == "free")
ok("unknown checkout ignored", hook(co(i, status="paid", id="nope")) == 200)
with cf.ThreadPoolExecutor(8) as x: codes = list(x.map(lambda _: hook(co(i, status="paid")), range(8)))
ok("paid, 8 calls at once count once", set(codes) == {200} and a.get("/billing").json()["plan"] == "pro" and 29.9 < days(a) <= 30)
hook(co(i, status="failed")); ok("a late failure removes nothing", a.get("/billing").json()["plan"] == "pro")
ok("other people unchanged", b.get("/billing").json()["plan"] == "free")
i = buy(a); httpx.get(f"{P}/set/{i}/paid")
ok("lost call: found by asking; 30 days added", a.get("/billing").json()["last"] == "paid" and 59.9 < days(a) <= 60)
two = [buy(b), buy(b)]
with cf.ThreadPoolExecutor(2) as x: list(x.map(lambda n: hook(co(n, status="paid")), two))
ok("two payments at once: 60 days", 59.9 < days(b) <= 60)
i = buy(a, "coop"); httpx.get(f"{P}/set/{i}/failed")
s = a.get("/billing").json(); ok("failed payment: plan kept", s["plan"] == "pro" and s["last"] == "failed")
i = buy(a, "coop"); hook(co(i, status="paid"))
ok("bigger plan", a.get("/billing").json()["plan"] == "coop" and 29.9 < days(a) <= 30)
ok("smaller plan refused meanwhile", a.post("/billing/checkout", json={"plan": "pro"}).status_code == 409)
ok("at most 10 tries per hour", [a.post("/billing/checkout", json={"plan": "coop"}).status_code for _ in range(8)][-1] == 429)
r = httpx.get(B + "/billing/return?payment=<script>&lang=zz", headers={"Accept": "text/html"})
ok("return page for the app, nothing injected", "vetpulse://profile/subscription?payment=no" in r.text and "<script>&" not in r.text)
print("all good")
