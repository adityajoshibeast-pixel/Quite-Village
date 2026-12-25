"""Serves this folder at http://127.0.0.1:4173 and opens the browser. Needs Python 3.8 or newer, nothing to install."""
import functools, http.server, os, sys, threading, webbrowser

root, port = os.path.dirname(os.path.abspath(__file__)), int(sys.argv[1]) if len(sys.argv) > 1 else 4173


class Handler(http.server.SimpleHTTPRequestHandler):
    # Windows sometimes calls .js files plain text, and browsers then refuse to run them, so the types are fixed here.
    extensions_map = {'': 'application/octet-stream', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
                      '.json': 'application/json', '.txt': 'text/plain; charset=utf-8', '.wasm': 'application/wasm', '.webp': 'image/webp', '.png': 'image/png',
                      '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary'}

    def log_message(self, *_):
        pass


try:
    server = http.server.ThreadingHTTPServer(('127.0.0.1', port), functools.partial(Handler, directory=root))
except OSError:
    sys.exit(f'Port {port} is taken. Try: python start.py {port + 1}')
address = f'http://127.0.0.1:{port}/'
print(f'Quiet Village runs at {address}\nKeep this window open while you play. Ctrl + C ends it.', flush=True)
if not os.environ.get('NO_BROWSER'):
    threading.Timer(0.5, webbrowser.open, [address]).start()
try:
    server.serve_forever()
except KeyboardInterrupt:
    pass
