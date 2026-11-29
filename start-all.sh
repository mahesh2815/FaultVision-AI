#!/usr/bin/env bash
set -Eeuo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"
BACKEND_PID=""
FRONTEND_PID=""
cleanup() {
  [[ -n "$FRONTEND_PID" ]] && kill "$FRONTEND_PID" 2>/dev/null || true
  [[ -n "$BACKEND_PID" ]] && kill "$BACKEND_PID" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

if [[ ! -f backend/.env ]] || ! grep -Eq '^MONGODB_URI=mongodb(\+srv)?://' backend/.env; then
  echo "[FaultVision] MongoDB Atlas URI not configured."
  echo "Run ./setup-mongodb.sh once, and enter the URI from Atlas > Connect > Drivers."
  exit 1
fi

if [[ ! -d backend/.venv ]]; then
  PYTHON_BIN="$(command -v python3.11 || command -v python3 || true)"
  if [[ -z "$PYTHON_BIN" ]]; then echo "Python 3.11+ is required."; exit 1; fi
  "$PYTHON_BIN" -m venv backend/.venv
fi
source backend/.venv/bin/activate
python -m pip install --upgrade pip
python -m pip install -r backend/requirements.txt

if [[ ! -d frontend/node_modules ]]; then
  if ! command -v npm >/dev/null 2>&1; then echo "Node.js/npm is required."; exit 1; fi
  (cd frontend && npm install)
fi

python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 > /tmp/faultvision-backend.log 2>&1 &
BACKEND_PID=$!
CONNECTED=0
for _ in $(seq 1 45); do
  if curl -fsS http://127.0.0.1:8000/api/health/database >/tmp/faultvision-db-health.json 2>/dev/null; then
    if grep -q '"database":"connected"' /tmp/faultvision-db-health.json; then CONNECTED=1; break; fi
  fi
  if ! kill -0 "$BACKEND_PID" 2>/dev/null; then break; fi
  sleep 1
done
if [[ "$CONNECTED" != "1" ]]; then
  echo "[FaultVision] MongoDB connection did NOT succeed; frontend will not be started as if everything were working."
  echo "Check Atlas Database Access password in backend/.env MONGODB_URI, Network Access IP allowlist, and cluster hostname."
  echo "Backend log: /tmp/faultvision-backend.log"
  tail -n 35 /tmp/faultvision-backend.log || true
  exit 1
fi

echo "[FaultVision] MongoDB Atlas connected successfully."
echo "[FaultVision] Starting frontend at http://localhost:5174"
(cd frontend && npm run dev -- --host 127.0.0.1) &
FRONTEND_PID=$!
wait "$FRONTEND_PID"
