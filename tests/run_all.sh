#!/bin/sh
# Runs every automated test. Each browser suite gets its OWN test server on its own port (the suites save settings and would disturb each other).
cd "$(dirname "$0")/.." || exit 1
start_server() {  # $1 = port
  TCSQ_PORT=$1 node --no-warnings tests/harness/serve.mjs > /tmp/tcsq_serve_$1.log 2>&1 &
  SERVER_PID=$!
  i=0; until curl -s -o /dev/null localhost:$1/api/health 2>/dev/null; do sleep 0.25; i=$((i+1)); [ $i -gt 40 ] && { echo "test server on port $1 did not start"; exit 1; }; done
}
set -e
echo "== price calculation";  node tests/calc.test.js
echo "== API (real SQL on SQLite stand-in)"; node tests/harness/build-api.mjs; node --no-warnings tests/api.test.mjs
echo "== PDF"; node tests/pdf.test.js
echo "== browser: phone layout"; start_server 8765; TCSQ_PORT=8765 python tests/e2e.py; kill $SERVER_PID
echo "== browser: desktop layout"; start_server 8766; TCSQ_PORT=8766 python tests/e2e_desktop.py; kill $SERVER_PID
echo "== browser: clickable map + Find"; start_server 8767; TCSQ_PORT=8767 python tests/e2e_map.py; kill $SERVER_PID
echo; echo "ALL SUITES PASSED"
