"""The app's server on the Mac the simulator runs on, for alerts alone: it answers as api/ does and tells what it was sent. It also hands
the simulator an alert as the sender writes one."""
import json, os, struct, subprocess, sys, tempfile, zlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

UDID, APP = sys.argv[1:3]
ALERT = {"aps": {"alert": {"title": "Maple Street School", "body": "2-hour delay today. Buses run snow routes. No breakfast."}, "sound": "default", "thread-id": "000000000002", "category": "SCHOOL",
                 "interruption-level": "time-sensitive", "relevance-score": 1, "mutable-content": 1},
         "v": 1, "school": "000000000002", "name": "Maple Street School", "day": "2027-01-12", "zone": "America/New_York", "kind": "status", "status": "delayed"}
NOW = {"v": 1, "at": 1799750820, "evening": 64, "midnight": 79, "now": 88, "near": 3, "call": None, "posted": None, "shift": None, "clock": None, "others": []}
# The storm card's three pushes as the sender writes them, by simctl, which may take none of them.
STORM = {
    "start": {"timestamp": 1799748000, "event": "start", "attributes-type": "StormMorning", "attributes": {"school": "130000000001", "name": "Lincoln High", "day": "2027-01-12", "zone": "America/New_York"},
              "content-state": NOW, "alert": {"title": "Lincoln High", "body": "Storm morning. 88% chance of no school."}},
    "update": {"timestamp": 1799751780, "event": "update", "content-state": {**NOW, "call": "closed", "posted": 1799751720}},
    "end": {"timestamp": 1799753580, "event": "end", "content-state": {**NOW, "call": "closed", "posted": 1799751720}},
}
said = []


def picture():
    """A school's own picture, 256 by 256, orange over green, as Settings keeps one."""
    rows = b"".join(b"\0" + (b"\xf0\x90\x20" if y < 150 else b"\x20\x60\x48") * 256 for y in range(256))
    def part(name, data):
        return struct.pack(">I", len(data)) + name + data + struct.pack(">I", zlib.crc32(name + data))
    return b"\x89PNG\r\n\x1a\n" + part(b"IHDR", struct.pack(">IIBBBBB", 256, 256, 8, 2, 0, 0, 0)) + part(b"IDAT", zlib.compress(rows)) + part(b"IEND", b"")


def simctl(*words):
    done = subprocess.run(["xcrun", "simctl", *words], capture_output=True, text=True, timeout=90)
    return (done.stdout + done.stderr).strip()


def push(what):
    with tempfile.NamedTemporaryFile("w", suffix=".apns", delete=False) as file:
        json.dump(what, file)
    return simctl("push", UDID, "com.snowlightmap.app", file.name)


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
        if self.path.startswith("/said-"):
            # What the server must have heard since the app was new: nothing, one phone, or that phone and its end.
            heard = [one for one in said if "/phones" in one["path"]]
            ways = [one["method"] for one in heard]
            right = {"nothing": ways == [], "new": ways[:1] == ["POST"] and ways.count("POST") == 1 and "DELETE" not in ways,
                     "gone": ways[:1] == ["POST"] and ways[-1] == "DELETE" and heard[-1]["key"] == "Bearer Zk3vQ8sT1nYb6RwXe0LmPg.u2Jf9KcVx7Ha4TqLz0WmBn5RsYd8GpEo1Ni6XbQv3Mk"}[self.path[6:]]
            return self.answer(200 if right else 409, heard)
        if self.path == "/push":
            return self.answer(200, {"told": push(ALERT)})
        if self.path.startswith("/storm-"):
            return self.answer(200, {"told": push({"aps": STORM[self.path[7:]]})})
        if self.path == "/picture":
            groups = [line.split("\t") for line in simctl("get_app_container", UDID, "com.snowlightmap.app", "groups").splitlines() if "\t" in line]
            for _, folder in groups:
                os.makedirs(folder + "/pictures", exist_ok=True)
                with open(folder + "/pictures/000000000002.png", "wb") as file:
                    file.write(picture())
            return self.answer(200, {"kept": [name for name, _ in groups]})
        if self.path == "/stop":
            return self.answer(200, {"told": simctl("terminate", UDID, "com.snowlightmap.app")[:200]})
        if self.path == "/fresh":
            # As on a phone that never had it: iOS forgets what was allowed.
            said.clear()
            simctl("terminate", UDID, "com.snowlightmap.app")
            return self.answer(200, {"told": simctl("uninstall", UDID, "com.snowlightmap.app") + simctl("install", UDID, APP)})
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
