import http.server,os,sys
os.chdir(sys.argv[1])
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(s,*a): pass
    def send_error(s,c,m=None,e=None):
        if c==404:
            b=open('404.html','rb').read(); s.send_response(404); s.send_header('Content-Type','text/html'); s.send_header('Content-Length',str(len(b))); s.end_headers(); s.wfile.write(b)
        else: super().send_error(c,m,e)
http.server.ThreadingHTTPServer(('127.0.0.1',int(sys.argv[2])),H).serve_forever()
