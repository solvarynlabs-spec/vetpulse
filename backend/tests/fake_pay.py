"""A stand-in for the card payment provider, for tests only: python fake_pay.py 8098. No money, no card."""
import json, secrets, sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

DB = {}


class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass

    def out(self, code, body, kind="application/json", **h):
        b = (body if isinstance(body, str) else json.dumps(body)).encode()
        self.send_response(code)
        for k, v in {"Content-Type": kind, "Content-Length": str(len(b)), **h}.items(): self.send_header(k, v)
        self.end_headers(); self.wfile.write(b)

    def do_POST(self):
        if not self.headers.get("Authorization", "").startswith("Bearer test_sk_"): return self.out(401, {})
        o = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        i = secrets.token_hex(8)
        DB[i] = {**o, "id": i, "entity": "checkout", "status": "pending", "checkout_url": f"http://127.0.0.1:{PORT}/pay/{i}"}
        self.out(200, DB[i])

    def do_GET(self):
        p = self.path.strip("/").split("/")
        c = DB.get(p[1]) if len(p) > 1 else None
        if not c: return self.out(404, {})
        if p[0] == "checkouts": return self.out(200, c)
        if p[0] == "set":  # /set/<id>/<status>
            c["status"] = p[2]
            return self.out(302, "", Location=c["success_url" if p[2] == "paid" else "failure_url"])
        self.out(200, f"<h1>TEST {c['amount']} DA</h1><a href='/set/{c['id']}/paid'>Payer</a> <a href='/set/{c['id']}/failed'>Annuler</a>", "text/html")


PORT = int(sys.argv[1])
ThreadingHTTPServer(("0.0.0.0", PORT), H).serve_forever()
