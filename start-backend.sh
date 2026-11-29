#!/bin/bash
set -e
cd "$(dirname "$0")"
if [ ! -d "backend/.venv" ]; then
  echo "backend/.venv not found. Run: python3.11 -m venv backend/.venv && source backend/.venv/bin/activate && pip install -r backend/requirements.txt"
  exit 1
fi
if [ ! -f "backend/.env" ] || ! grep -q '^MONGODB_URI=mongodb' backend/.env; then
  echo "MongoDB is not configured. Run ./setup-mongodb.sh and paste your Atlas connection URI when prompted."
  exit 1
fi
source backend/.venv/bin/activate
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload
