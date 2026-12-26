"""The app's server on the Mac the simulator runs on, for alerts alone: it answers as api/ does and tells what it was sent. It also hands
the simulator an alert as the sender writes one."""
import json, subprocess, sys, tempfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

UDID = sys.argv[1]
ALERT = {"aps": {"alert": {"title": "Maple Street School", "body": "2-hour delay today. Buses run snow routes. No breakfast."}, "sound": "default", "thread-id": "000000000002", "category": "SCHOOL",
                 "interruption-level": "time-sensitive", "relevance-score": 1, "mutable-content": 1},
         "v": 1, "school": "000000000002", "name": "Maple Street School", "day": "2027-01-12", "zone": "America/New_York", "kind": "status", "status": "delayed"}
said = []


class Answers(BaseHTTPRequestHandler):
    def answer(self, status, body=None):
        data = b"" if body is None else json.dumps(body).encode()
        self.send_response(status)
        self.send_header("content-type", "application/json; charset=utf-8")
        self.send_header("content-length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def heard(self):
        sent = self.rfile.read(int(self.headers.get("content-length") or 0)).decode()
        try:
            sent = json.loads(sent) if sent else None
        except ValueError:
            pass
        said.append({"method": self.command, "path": self.path, "key": self.headers.get("authorization"), "body": sent})
        print(json.dumps(said[-1]), flush=True)

    def do_GET(self):
        if self.path == "/said":
            return self.answer(200, [one for one in said if "/phones" in one["path"]])
        if self.path == "/push":
            with tempfile.NamedTemporaryFile("w", suffix=".apns", delete=False) as file:
                json.dump(ALERT, file)
            told = subprocess.run(["xcrun", "simctl", "push", UDID, "com.snowlightmap.app", file.name], capture_output=True, text=True, timeout=60)
            return self.answer(200, {"told": (told.stdout + told.stderr).strip()})
        if self.path == "/stop":
            subprocess.run(["xcrun", "simctl", "terminate", UDID, "com.snowlightmap.app"], capture_output=True, timeout=60)
            return self.answer(200, {})
        self.answer(404, {"error": "not_found"})

    def do_POST(self):
        self.heard()
        self.answer(201, {"id": "Zk3vQ8sT1nYb6RwXe0LmPg", "secret": "u2Jf9KcVx7Ha4TqLz0WmBn5RsYd8GpEo1Ni6XbQv3Mk"})

    def do_PUT(self):
        self.heard()
        self.answer(200, {"ok": True})

    def do_DELETE(self):
        self.heard()
        self.answer(204)

    def log_message(self, *words):
        pass


ThreadingHTTPServer(("127.0.0.1", 8124), Answers).serve_forever()
