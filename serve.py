#!/usr/bin/env python3
"""
Development server for SciQuiz. The iPad installation is hosted on GitHub Pages.

Usage:
  python3 serve.py [port]
"""

import http.server
import socket
import socketserver
import sys
import os
import subprocess
from pathlib import Path

DEFAULT_PORT = 8080

def get_local_ips():
    ips = []
    # Try hostname resolution
    try:
        hostname = socket.gethostname()
        for info in socket.getaddrinfo(hostname, None):
            ip = info[4][0]
            if not ip.startswith("127.") and ":" not in ip:
                ips.append(ip)
    except Exception:
        pass

    # Try route socket
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(('10.255.255.255', 1))
        ip = s.getsockname()[0]
        if ip not in ips and not ip.startswith('127.'):
            ips.append(ip)
        s.close()
    except Exception:
        pass

    # Try macOS ifconfig check
    try:
        out = subprocess.check_output(["ifconfig"], text=True)
        for line in out.splitlines():
            line = line.strip()
            if line.startswith("inet ") and not line.startswith("inet 127."):
                parts = line.split()
                if len(parts) >= 2:
                    ip = parts[1]
                    if ip not in ips:
                        ips.append(ip)
    except Exception:
        pass

    if not ips:
        ips.append("127.0.0.1")
    return ips

class PWAHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        # Enable caching headers & Service Worker friendliness
        self.send_header('Cache-Control', 'no-cache')
        self.send_header('Service-Worker-Allowed', '/')
        super().end_headers()

    def guess_type(self, path):
        # Ensure correct MIME types for PWA assets
        if path.endswith('.json') or path.endswith('.webmanifest'):
            return 'application/json'
        if path.endswith('.js'):
            return 'application/javascript'
        if path.endswith('.css'):
            return 'text/css'
        if path.endswith('.svg'):
            return 'image/svg+xml'
        return super().guess_type(path)

def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_PORT
    web_dir = Path(__file__).resolve().parent
    os.chdir(web_dir)

    ips = get_local_ips()
    print("Install on iPad: https://lcarey.github.io/offline_quiz/")
    print(f"Local development and offline testing: http://localhost:{port}/")
    for ip in ips:
        print(f"LAN preview (online only): http://{ip}:{port}/")
    print("Press Ctrl+C to stop.")

    socketserver.TCPServer.allow_reuse_address = True
    with socketserver.TCPServer(("", port), PWAHandler) as httpd:
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nServer stopped. Happy offline quizzing!")

if __name__ == "__main__":
    main()
