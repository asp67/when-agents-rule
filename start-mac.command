#!/bin/sh
# Double-click this file to play WAR. Nothing to install: macOS brings everything it needs.
# If macOS refuses to open it: README.md, "Quick start".
cd "$(dirname "$0")" || exit 1
if command -v perl >/dev/null 2>&1; then perl tools/start/serve.pl "$@"
elif command -v node >/dev/null 2>&1; then node serve.cjs --open
else echo "WAR needs Node here. Get it from https://nodejs.org, then start this file again."; false
fi || { printf 'Press Enter to close this window. '; read -r _; exit 1; }
