"""Made-up files for made-up schools, served on the Mac the simulator runs on, as the live host serves them: the closings,
and each school's own part of the chances. The test turns the stages and the Mac's clock, which is the simulator's."""
import json, os, random, struct, subprocess, sys, threading, time
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote
from zoneinfo import ZoneInfo

OUT, UDID = sys.argv[1:3]
NEW_YORK = ZoneInfo("America/New_York")
DIRECTORY = {"generated_on": "2026-09-24", "schools": 13001, "districts": 13000}
NAMES = ["Maple Street School", "Northwest Valley Regional Vocational Technical High School", "Lakeside Elementary School"]
IDS = ["%012d" % (at + 2) for at in range(len(NAMES))]
ROWS = [[IDS[at], NAMES[at], at, at, "%07d" % at, "Synthetic District One", None, None, "GA", None, None, "06", "08", None, None, []] for at in range(len(NAMES))]
STILL = {
    "/data/files.json": {"schema_version": 1, "directory": DIRECTORY, "files": {"schools/details/index.json": "schools/details/index.json", "schools/points.bin": "schools/points.bin"}, "live": {"root": None, "fallback": None}},
    "/data/schools/details/index.json": {"schema_version": 1, "directory": DIRECTORY, "shards": 1, "first_ids": ["000000000002"], "files": ["0.json"]},
    "/data/schools/details/0.json": {"schema_version": 1, "directory": DIRECTORY, "first": 0, "rows": ROWS, "shown": [[name, "Synthetic District One"] for name in NAMES]},
}
# Three made-up schools, where the picture tour's made-up town is, in a city, and by the sea.
HOMES = [(-83.15, 32.69), (-84.42, 33.78), (-81.12, 32.04)]


def places():
    """Every school's place: the three, then made-up ones scattered round them, in towns; the rest far away."""
    dice = random.Random(7)
    spots = list(HOMES)
    for (lon, lat), many, wide in zip(HOMES, (170, 900, 220), (0.75, 0.42, 0.6)):
        towns = [(lon, lat, 3)] + [(lon + dice.uniform(-wide, wide), lat + dice.uniform(-wide, wide) * 0.8, dice.choice((1, 1, 2, 3))) for _ in range(26)]
        for _ in range(many):
            x, y, _ = dice.choices(towns, [town[2] for town in towns])[0]
            spots.append((x + dice.gauss(0, 0.055), y + dice.gauss(0, 0.045)))
    while len(spots) < DIRECTORY["schools"]:
        spots.append((dice.uniform(-104, -96), dice.uniform(37, 47)))
    return spots


SPOTS = places()
POINTS = struct.pack("<4sHHII", b"SLPT", 1, 13, len(SPOTS), DIRECTORY["districts"]) + b"".join(struct.pack("<iiIB", round(x * 1e6), round(y * 1e6), at % DIRECTORY["districts"], 0) for at, (x, y) in enumerate(SPOTS))
state = {"up": True, "posted": None, "chance": 0.41, "around": 0, "points": True}


def stamp(at):
    return datetime.fromtimestamp(at, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def day(ahead=0):
    return (datetime.now(NEW_YORK).date() + timedelta(days=ahead)).isoformat()


def closings():
    """`posted` is the three schools' own row: [status, days ahead, minutes ago]. `around` is how many of ten of the others are posted
    closed that day, and half as many of those left are delayed."""
    rows = []
    if state["posted"] is not None:
        code, ahead, ago = state["posted"]
        dice = random.Random(11)
        at, statuses = [0, 1, 2], [code] * 3
        for school in range(3, 1400):
            if dice.random() < state["around"] / 10:
                at.append(school); statuses.append(0)
            elif dice.random() < state["around"] / 20:
                at.append(school); statuses.append(1)
        gaps = [school - last - 1 for last, school in zip([-1] + at, at)]
        shifted = [one for one in statuses if one in (1, 3)]
        rows = [{"day": day(ahead), "gaps": gaps, "statuses": statuses, "announced": [ago] * len(at), "reasons": [0] * len(at),
                 "shifts": [120 if one == 1 else None for one in shifted], "clocks": [600 if one == 1 else 750 for one in shifted], "manual": [], "details": []}]
    return {"schema_version": 1, "generated_at": stamp(time.time()), "directory": DIRECTORY, "days": rows}


def part(number):
    chance = lambda much: {"state": "forecast", "p_no_school": much, "p_delay": 0.1, "reasons": [0]} if much is not None else {"state": "no_threat"}
    days = [chance(None), chance(state["chance"])]
    districts = [{"district": at, "time_zone": "America/New_York", "neighbors": list(range(at + 1, at + 7)), "days": days} for at in sorted(set(range(0, 12000, 80)) | {1, 2})]
    return {"schema_version": 1, "generated_at": stamp(time.time() - 60), "directory": DIRECTORY, "days": [day(), day(1)], "part": number, "parts": 127, "school_rows": 0,
            "districts": districts, "schools": [], "outlooks": [], "zones": []}


def run(*what, wait=60):
    return subprocess.run(what, capture_output=True, text=True, timeout=wait)


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def answer(self, code, body=b""):
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = unquote(self.path.split("?")[0])
        parts = path.strip("/").split("/")
        if parts[0] == "clock":
            # MMDDhhmm, in New York, of 2027.
            said = run("sudo", "date", parts[1] + "2027.00")
            return self.answer(200 if said.returncode == 0 else 500)
        if parts[0] == "say":
            for word in parts[1:]:
                name, value = word.split("=")
                state[name] = json.loads(value.replace("+", ","))
            return self.answer(200)
        if parts[0] == "ui":
            run("xcrun", "simctl", "ui", UDID, parts[1], parts[2])
            return self.answer(200)
        body = None
        if path.endswith("/live/closings.json"):
            body = closings()
        elif "/predictions/parts/" in path:
            body = part(int(parts[-1].split(".")[0]))
        elif path.endswith("/predictions/latest.json"):
            body = {key: value for key, value in part(0).items() if key not in ("part", "parts")}
        elif path == "/data/schools/points.bin" and state["points"]:
            body = POINTS
        elif path in STILL:
            body = STILL[path]
        if not state["up"]:
            # No word of the host's own: the connection just ends, as with no network.
            self.close_connection = True
            return None
        if body is None:
            return self.answer(404)
        return self.answer(200, body if isinstance(body, bytes) else json.dumps(body, separators=(",", ":")).encode())

    def log_message(self, form, *values):
        sys.stderr.write("%s %s\n" % (datetime.now(NEW_YORK).strftime("%a %H:%M:%S"), form % values))
        sys.stderr.flush()


def weigh():
    """What the widgets' process holds, by the Mac's own count, whenever it is there."""
    with open(os.path.join(OUT, "memory.txt"), "w") as told:
        while True:
            # A busy Mac may leave one of these without an answer: the next round asks again.
            try:
                for line in run("ps", "-axo", "pid=,rss=,comm=", wait=10).stdout.splitlines():
                    if line.strip().endswith("SnowlightWidget"):
                        pid, rss, _ = line.split(None, 2)
                        said = run("footprint", pid, wait=10).stdout
                        held = " | ".join(row.strip() for row in said.splitlines() if "ootprint" in row)
                        told.write("%s around=%d pid %s resident %.0f MB; %s\n" % (datetime.now(NEW_YORK).strftime("%a %H:%M:%S"), state["around"], pid, int(rss) / 1024, held))
            except subprocess.TimeoutExpired as late:
                told.write("no answer from %s\n" % late.cmd[0])
            told.flush()
            time.sleep(3)


threading.Thread(target=weigh, daemon=True).start()
ThreadingHTTPServer(("127.0.0.1", 8123), Handler).serve_forever()
