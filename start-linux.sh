#!/bin/sh
# Starts WAR. In the file manager: right-click, "Run as a Program". In a terminal: ./start-linux.sh
# Nothing to install: nearly every Linux brings Perl or Python along.
cd "$(dirname "$0")" || exit 1
if command -v perl >/dev/null 2>&1 && perl -MIO::Socket::INET -MCwd -MPOSIX -e 1 2>/dev/null; then perl tools/start/serve.pl "$@"
elif command -v node >/dev/null 2>&1; then node serve.cjs --open
elif command -v python3 >/dev/null 2>&1; then
    echo "WAR is running at http://localhost:8088/  Keep this window open while you play."
    (sleep 1; xdg-open http://localhost:8088/ >/dev/null 2>&1) &
    python3 -m http.server 8088 --bind 127.0.0.1
else echo "WAR needs Perl, Python 3 or Node. Install one of them, then start this file again."; false
fi || { printf 'Press Enter to close this window. '; read -r _; exit 1; }
