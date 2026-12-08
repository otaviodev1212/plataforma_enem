# Servidor local de desenvolvimento: serve a pasta frontend/ sem cache,
# para o navegador sempre pegar a versão mais nova dos arquivos.
import http.server
import os
import sys

PORTA = int(sys.argv[1]) if len(sys.argv) > 1 else 5500
PASTA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "frontend")


class SemCache(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=PASTA, **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store, must-revalidate")
        super().end_headers()


http.server.ThreadingHTTPServer(("127.0.0.1", PORTA), SemCache).serve_forever()
