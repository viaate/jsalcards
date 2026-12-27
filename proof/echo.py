import http.server


class Echo(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        print(self.path, "|", "Range:", self.headers.get("Range"), "|", "Accept-Encoding:", self.headers.get("Accept-Encoding"), flush=True)
        self.send_response(200)
        self.send_header("Content-Length", "2")
        self.end_headers()
        self.wfile.write(b"ok")

    def log_message(self, *args):
        pass


http.server.HTTPServer(("127.0.0.1", 8099), Echo).serve_forever()
