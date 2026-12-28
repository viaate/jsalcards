"""What the test asks of the Mac: a picture of the screen, the phone's settings, and the app taken off it."""
import subprocess, sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

OUT, APP, PHONE = sys.argv[1:4]


def simctl(*what, wait=30):
    try:
        return subprocess.run(["xcrun", "simctl", *what], timeout=wait).returncode == 0
    except subprocess.TimeoutExpired:
        return False


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def do_GET(self):
        parts = self.path.split("?")[0].strip("/").split("/")
        done = False
        if parts[0] == "shot":
            name = "".join(c for c in parts[1] if c.isalnum() or c == "-")
            done = any(simctl("io", PHONE, "screenshot", f"{OUT}/{name}.png", wait=25) for _ in range(3))
        elif parts[0] == "without":
            # From here on this is the phone of somebody who does not have the app.
            done = simctl("uninstall", PHONE, APP, wait=60)
        elif parts[0] == "stop":
            done = simctl("terminate", PHONE, "com.apple.MobileSMS")
        elif parts[0] == "ui" and parts[1] in ("appearance", "content_size") and parts[2].replace("-", "").isalpha():
            done = simctl("ui", PHONE, parts[1], parts[2])
        self.send_response(200 if done else 404)
        self.send_header("Content-Length", "0")
        self.end_headers()

    def log_message(self, form, *values):
        sys.stderr.write(form % values + "\n")
        sys.stderr.flush()


ThreadingHTTPServer(("127.0.0.1", 8123), Handler).serve_forever()
