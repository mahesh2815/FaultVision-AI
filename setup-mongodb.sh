#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
echo "FaultVision AI - MongoDB and Gmail OTP setup"
echo "Paste the FULL MongoDB Atlas URI copied from Atlas > Connect > Drivers."
echo "Use the Database Access user's current password in this URI."
echo "Do not paste your URI/password into chat or commit backend/.env."
read -r -s -p "MongoDB URI: " MONGODB_URI
echo
if [[ "$MONGODB_URI" != mongodb+srv://* && "$MONGODB_URI" != mongodb://* ]]; then
  echo "Invalid URI: it must start with mongodb+srv:// or mongodb://"
  exit 1
fi
read -r -p "Gmail address used to SEND OTP (blank to configure later): " SMTP_USERNAME
SMTP_APP_PASSWORD=""
if [[ -n "$SMTP_USERNAME" ]]; then
  read -r -s -p "Google App Password (not Gmail login password): " SMTP_APP_PASSWORD
  echo
  if [[ -z "$SMTP_APP_PASSWORD" ]]; then
    echo "No App Password entered; OTP email settings will be left unconfigured."
    SMTP_USERNAME=""
  fi
fi
mkdir -p backend
umask 077
{
  printf 'MONGODB_URI=%s\n' "$MONGODB_URI"
  printf 'MONGODB_DATABASE=faultvision\n'
  printf 'MONGODB_SERVER_SELECTION_TIMEOUT_MS=15000\n'
  printf 'MONGODB_CONNECT_TIMEOUT_MS=15000\n'
  if [[ -n "$SMTP_USERNAME" ]]; then
    printf 'SMTP_HOST=smtp.gmail.com\nSMTP_PORT=587\n'
    printf 'SMTP_USERNAME=%s\nSMTP_FROM_EMAIL=%s\n' "$SMTP_USERNAME" "$SMTP_USERNAME"
    printf 'SMTP_APP_PASSWORD=%s\n' "${SMTP_APP_PASSWORD// /}"
  fi
} > backend/.env
unset MONGODB_URI SMTP_APP_PASSWORD
chmod 600 backend/.env
echo "Saved backend/.env with restricted file permissions."
echo "Next run: ./start-backend.sh"
echo "If Atlas says bad auth, reset the faultvision_admin Database Access password and paste the updated full URI."
if [[ -z "$SMTP_USERNAME" ]]; then
  echo "Gmail OTP not configured yet. Re-run this script with your Gmail and Google App Password, or add SMTP values to backend/.env."
fi
