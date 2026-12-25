"""Made-up files for ten made-up schools, served on the Mac the simulator runs on: the chance of no school goes
41, 53, 64, and then the school is closed. The test turns the stages; it can also ask for a picture of the screen."""
import json, os, subprocess, sys, threading, time
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from zoneinfo import ZoneInfo

OUT, APP = sys.argv[1:3]
NEW_YORK = ZoneInfo("America/New_York")
DIRECTORY = {"generated_on": "2026-09-24", "schools": 10, "districts": 1}
STAGES = {"41": 0.41, "53": 0.53, "64": 0.64, "closed": 0.64}
state = {"stage": "41", "since": time.time()}


def stamp(at):
    return datetime.fromtimestamp(at, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def days():
    today = datetime.now(NEW_YORK).date()
    return today.isoformat(), (today + timedelta(days=1)).isoformat()


def closings():
    rows = []
    if state["stage"] == "closed":
        ago = int((time.time() - state["since"]) // 60)
        rows = [{"day": days()[1], "gaps": [0], "statuses": [0], "announced": [ago], "reasons": [0], "shifts": [], "clocks": [], "manual": [], "details": []}]
    return {"schema_version": 1, "generated_at": stamp(time.time()), "directory": DIRECTORY, "days": rows}


def predictions(part=None):
    chance = {"state": "forecast", "p_no_school": STAGES[state["stage"]], "p_delay": 0.1, "reasons": [0]}
    districts = [{"district": 0, "time_zone": "America/New_York", "neighbors": [], "days": [{"state": "no_threat"}, chance]}]
    if state.get("big") and not part:
        # As large as the real file on a stormy evening, to see what the extension needs for it.
        districts += [{"district": at, "time_zone": "America/New_York", "neighbors": list(range(at + 1, at + 7)), "days": [chance, chance]} for at in range(1, 13000)]
    return {
        "schema_version": 1, "generated_at": stamp(state["since"]), "directory": DIRECTORY, "days": list(days()),
        "districts": districts,
        "schools": [], "outlooks": [], "zones": [], **({} if part is None else {"part": part, "parts": 127}),
    }


NAMES = [one + " School" for one in ("Maple Street", "Oak Street", "Birch Lane", "Cedar Road", "Elm Street", "Pine Hill", "Willow Way", "Aspen Court", "Linden Road", "Juniper Lane")]
IDS = ["%012d" % (at + 2) for at in range(len(NAMES))]
ROWS = [[IDS[at], NAMES[at], 0, 0, "0000001", "Synthetic District One", None, None, "GA", None, None, "06", "08", None, None, []] for at in range(len(NAMES))]
STILL = {
    "/data/files.json": {"schema_version": 1, "directory": DIRECTORY, "files": {"schools/details/index.json": "schools/details/index.json"}, "live": {"root": None, "fallback": None}},
    "/data/schools/details/index.json": {"schema_version": 1, "directory": DIRECTORY, "shards": 1, "first_ids": ["000000000002"], "files": ["0.json"]},
    "/data/schools/details/0.json": {"schema_version": 1, "directory": DIRECTORY, "first": 0, "rows": ROWS, "shown": [[name, "Synthetic District One"] for name in NAMES]},
}


def screen(path):
    """The screen's pixels: a function of two parts of the whole, and the size."""
    subprocess.run(["sips", "-s", "format", "bmp", path, "--out", path + ".bmp"], capture_output=True, timeout=30)
    return pixels(path + ".bmp")


def pixels(path):
    with open(path, "rb") as file:
        data = file.read()
    os.remove(path)
    number = lambda at, size: int.from_bytes(data[at:at + size], "little", signed=True)
    start, wide, high, deep = number(10, 4), number(18, 4), number(22, 4), number(28, 2) // 8
    row = (wide * deep + 3) // 4 * 4

    def color(x, y):
        line = int(abs(high) * y)
        at = start + (line if high < 0 else abs(high) - 1 - line) * row + int(wide * x) * deep
        return data[at + 2], data[at + 1], data[at]
    return color


def is_sheet(color):
    """A card opened over the chat darkens what is behind it."""
    return sum(color(0.03, 0.012)) < 3 * 238


def is_ring(color):
    """The teal of the ring somewhere in the chat."""
    for down in range(60, 180):
        for across in range(20, 99):
            red, green, blue = color(across / 100, down / 200)
            if red < 70 and 125 < green < 200 and 110 < blue < 185:
                return True
    return False


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def answer(self, code, body=b""):
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        # As the live host does: with it the app knows an answer, a "not found" too, for the host's own and stays there.
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = self.path.split("?")[0]
        parts = path.strip("/").split("/")
        if parts[0] == "stage" and parts[1] in STAGES:
            state.update(stage=parts[1], since=time.time())
            return self.answer(200)
        if parts[0] == "shot":
            name = "".join(c for c in parts[1] if c.isalnum() or c == "-")
            for _ in range(3):
                try:
                    subprocess.run(["xcrun", "simctl", "io", "booted", "screenshot", f"{OUT}/{name}.png"], timeout=25)
                    break
                except subprocess.TimeoutExpired:
                    pass
            return self.answer(200)
        if parts[0] == "is":
            subprocess.run(["xcrun", "simctl", "io", "booted", "screenshot", f"{OUT}/../is.png"], timeout=40)
            color = screen(f"{OUT}/../is.png")
            return self.answer(200 if {"sheet": is_sheet, "ring": is_ring}[parts[1]](color) else 404)
        if parts[0] == "tell":
            state.update(told=True)
            return self.answer(200)
        if parts[0] == "untell":
            state.update(told=False)
            return self.answer(200)
        if parts[0] == "told":
            return self.answer(200, f"https://snowlightmap.com/?school={IDS[0]}&card=1&day={days()[1]}".encode()) if state.get("told") else self.answer(404)
        if parts[0] in ("big", "small"):
            state.update(big=parts[0] == "big", since=time.time())
            return self.answer(200)
        if parts[0] == "mark":
            return self.answer(200)
        if parts[0] == "opens":
            # As iOS does with the address a tap on a card hands it.
            subprocess.run(["xcrun", "simctl", "openurl", "booted", "snowlight://school/" + IDS[int(parts[1])]], timeout=30)
            return self.answer(200)
        if parts[0] == "without":
            # From here on this is the phone of somebody who does not have the app.
            subprocess.run(["xcrun", "simctl", "uninstall", "booted", APP], timeout=40)
            return self.answer(200)
        if parts[0] == "ui" and parts[1] in ("appearance", "content_size", "increase_contrast") and parts[2].replace("-", "").isalpha():
            subprocess.run(["xcrun", "simctl", "ui", "booted", parts[1], parts[2]], timeout=30)
            return self.answer(200)
        if path.endswith("/live/closings.json"):
            return self.answer(200, json.dumps(closings()).encode())
        if "/predictions/parts/" in path and not state.get("big"):
            # Every made-up school is in the first part. With "big" there are none, so the cards go by the whole file.
            return self.answer(200, json.dumps(predictions(int(parts[-1].split(".")[0]))).encode())
        if path.endswith("/predictions/latest.json"):
            return self.answer(200, json.dumps(predictions()).encode())
        if path in STILL:
            return self.answer(200, json.dumps(STILL[path]).encode())
        return self.answer(404)

    def log_message(self, form, *values):
        sys.stderr.write("%s %s %s\n" % (datetime.now(NEW_YORK).strftime("%H:%M:%S"), state["stage"], form % values))
        sys.stderr.flush()


def weigh():
    """What the extension holds, every second, by the Mac's own count."""
    with open(os.path.join(OUT, "..", "memory.txt"), "w") as told:
        while True:
            for line in subprocess.run(["ps", "-axo", "pid=,rss=,comm="], capture_output=True, text=True).stdout.splitlines():
                if line.endswith("SnowlightCard"):
                    pid, rss, _ = line.split(None, 2)
                    told.write("%s %s big=%s pid %s resident %.0f MB\n" % (time.strftime("%H:%M:%S"), state["stage"], bool(state.get("big")), pid, int(rss) / 1024))
                    if state.get("big") or int(time.time()) % 5 == 0:
                        said = subprocess.run(["footprint", pid], capture_output=True, text=True).stdout
                        told.write("  " + " | ".join(row.strip() for row in said.splitlines() if "ootprint" in row) + "\n")
            told.flush()
            time.sleep(1)


os.makedirs(OUT, exist_ok=True)
threading.Thread(target=weigh, daemon=True).start()
ThreadingHTTPServer(("127.0.0.1", 8123), Handler).serve_forever()
