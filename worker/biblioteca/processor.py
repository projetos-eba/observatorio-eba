import base64
import http.client
import ipaddress
import json
import os
import re
import socket
import ssl
import subprocess
import tempfile
from html.parser import HTMLParser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urljoin, urlsplit


class Article(HTMLParser):
    def __init__(self):
        super().__init__()
        self.hidden = 0
        self.lines = []
        self.title = ""
        self.in_title = False

    def handle_starttag(self, tag, attrs):
        if tag in ("style", "script", "noscript", "svg"):
            self.hidden += 1
        if tag == "title":
            self.in_title = True
        if tag in ("p", "h1", "h2", "h3", "article", "li"):
            self.lines.append("\n")

    def handle_endtag(self, tag):
        if tag in ("style", "script", "noscript", "svg"):
            self.hidden = max(0, self.hidden - 1)
        if tag == "title":
            self.in_title = False

    def handle_data(self, text):
        if not self.hidden:
            self.lines.append(text)
            if self.in_title:
                self.title += text


def article(url):
    for _ in range(4):
        u = urlsplit(url)
        if u.scheme != "https" or not u.hostname or u.username or u.password or u.port not in (None, 443):
            raise ValueError("URL inválida")
        host = u.hostname.encode("idna").decode()
        addresses = [s[4][0] for s in socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)]
        if not addresses or any(not ipaddress.ip_address(a).is_global for a in addresses):
            raise ValueError("Endereço indisponível")
        conn = http.client.HTTPSConnection(host, timeout=10)
        try:
            # Pin the verified public address while verifying TLS for the original host.
            sock = socket.create_connection((addresses[0], 443), timeout=10)
            conn.sock = ssl.create_default_context().wrap_socket(sock, server_hostname=host)
            conn.request("GET", (u.path or "/") + ("?" + u.query if u.query else ""), headers={"Accept": "text/html", "User-Agent": "EBA-Biblioteca/1.0"})
            r = conn.getresponse()
            if r.status in (301, 302, 303, 307, 308):
                url = urljoin(url, r.getheader("Location", ""))
                continue
            if r.status != 200 or "text/html" not in r.getheader("Content-Type", ""):
                raise ValueError("Página indisponível")
            body = r.read(2_000_001)
            if len(body) > 2_000_000:
                raise ValueError("Página longa")
            parser = Article()
            parser.feed(body.decode("utf-8", "replace"))
            lines = [" ".join(s.split())[:2000] for s in "".join(parser.lines).split("\n") if len(s.strip()) > 20]
            return {"title": parser.title, "segments": [{"text": s} for s in lines[:80]], "frames": []}
        finally:
            conn.close()
    raise ValueError("Redirecionamentos excedidos")


def run(args, timeout=60):
    return subprocess.run(args, check=True, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=timeout).stdout


def extract(file, mime, options):
    if mime == "application/pdf":
        info = run(["pdfinfo", file]).decode()
        pages = int(re.search(r"^Pages:\s+(\d+)", info, re.M)[1])
        if pages > 200:
            raise ValueError("Limite de páginas")
        first, last = int(options["firstPage"]), min(pages, int(options["lastPage"]))
        segments = []
        for page in range(first, last + 1):
            bounds = ["-f", str(page), "-l", str(page)]
            text = run(["pdftotext", *bounds, file, "-"]).decode().strip()
            if len(text) < 15:
                prefix = str(file) + "-ocr"
                run(["pdftoppm", *bounds, "-scale-to", "1400", "-singlefile", "-png", file, prefix])
                text = run(["tesseract", prefix + ".png", "stdout", "-l", "por+eng"]).decode().strip()
            if text:
                segments.append({"page": page, "text": text[:6000]})
        return {"segments": segments, "frames": []}
    duration = float(run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]))
    start, end = int(options["start"]), min(duration, int(options["end"]))
    if not 0 < duration <= 3600 or not 0 < end - start <= 600:
        raise ValueError("Intervalo inválido")
    frames = []
    for n in range(min(6, max(1, int(end-start)))):
        second = start + n * (end-start) / 6
        data = run(["ffmpeg", "-v", "error", "-ss", str(second), "-i", file, "-frames:v", "1", "-vf", "scale=480:480:force_original_aspect_ratio=decrease", "-f", "mjpeg", "-"])
        if data:
            frames.append({"second": round(second, 2), "image": base64.b64encode(data).decode()})
    result = {"segments": [], "frames": frames}
    if run(["ffprobe", "-v", "error", "-select_streams", "a:0", "-show_entries", "stream=index", "-of", "csv=p=0", file]).strip():
        audio = run(["ffmpeg", "-v", "error", "-ss", str(start), "-i", file, "-t", str(end-start), "-vn", "-ac", "1", "-ar", "16000", "-b:a", "48k", "-f", "mp3", "-"])
        result["audio"] = base64.b64encode(audio).decode()
    return result


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200 if self.path == "/health" else 404)
        self.end_headers()

    def do_POST(self):
        try:
            mime = self.headers.get("content-type", "")
            size = int(self.headers["content-length"])
            if not 0 < size <= 512 * 1024**2:
                raise ValueError("Tamanho inválido")
            if mime == "application/json" and size <= 8192:
                result = article(json.loads(self.rfile.read(size))["url"])
            else:
                with tempfile.TemporaryDirectory() as folder:
                    file = Path(folder) / "original"
                    with file.open("wb") as f:
                        while size:
                            chunk = self.rfile.read(min(1024**2, size))
                            if not chunk:
                                raise ValueError("Envio incompleto")
                            f.write(chunk)
                            size -= len(chunk)
                    opts = {k: v[0] for k, v in parse_qs(urlsplit(self.path).query).items()}
                    result = extract(file, mime, opts)
            body = json.dumps(result).encode()
            self.send_response(200)
            self.send_header("content-type", "application/json")
            self.send_header("content-length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        except (ValueError, OSError, KeyError, subprocess.SubprocessError, http.client.HTTPException):
            self.send_error(422, "Material indisponivel")


if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", int(os.environ.get("PORT", "8080"))), Handler).serve_forever()

