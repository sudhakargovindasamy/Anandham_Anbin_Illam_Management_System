#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND="$ROOT/backend"
FRONTEND="$ROOT/frontend"
BACKEND_PORT="8080"
if [[ -f "$BACKEND/.env" ]]; then
  ENV_PORT="$(grep -E '^SERVER_PORT=' "$BACKEND/.env" | tail -n1 | cut -d'=' -f2- | tr -d '\r')"
  [[ -n "$ENV_PORT" ]] && BACKEND_PORT="$ENV_PORT"
fi
FRONTEND_URL="http://localhost:5173"
BACKEND_HEALTH="http://localhost:${BACKEND_PORT}/actuator/health"

echo "============================================"
echo "  Anbin Illam - Starting Application"
echo "============================================"
echo

# Ensure .env files exist
if [[ ! -f "$BACKEND/.env" && -f "$BACKEND/.env.example" ]]; then
  cp "$BACKEND/.env.example" "$BACKEND/.env"
  echo "[INFO] Created backend/.env from .env.example"
fi
if [[ ! -f "$FRONTEND/.env" && -f "$FRONTEND/.env.example" ]]; then
  cp "$FRONTEND/.env.example" "$FRONTEND/.env"
  echo "[INFO] Created frontend/.env from .env.example"
fi

# Warn if backend/.env still has placeholder values
if grep -q "replace_with_" "$BACKEND/.env" 2>/dev/null; then
  echo "[WARN] backend/.env still has placeholder values (e.g. replace_with_db_password)."
  echo "       The backend may fail to connect to PostgreSQL until you update backend/.env."
  echo
fi

# Check required tools
for cmd in java mvn node npm; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "[ERROR] '$cmd' is not installed or not in PATH."
    echo "        On Ubuntu, install with: sudo apt update && sudo apt install -y openjdk-21-jdk maven nodejs npm curl"
    exit 1
  fi
done

# Install frontend dependencies if missing
if [[ ! -d "$FRONTEND/node_modules" ]]; then
  echo "[INFO] Installing frontend dependencies..."
  (cd "$FRONTEND" && npm install)
fi

BACKEND_PID=""
FRONTEND_PID=""

cleanup() {
  echo
  echo "[INFO] Stopping servers..."
  [[ -n "$FRONTEND_PID" ]] && kill "$FRONTEND_PID" 2>/dev/null || true
  [[ -n "$BACKEND_PID" ]] && kill "$BACKEND_PID" 2>/dev/null || true
  wait 2>/dev/null || true
  echo "[DONE] Stopped."
}
trap cleanup INT TERM EXIT

# Start Backend
echo "[INFO] Starting Backend (Spring Boot) on http://localhost:${BACKEND_PORT} ..."
(cd "$BACKEND" && mvn spring-boot:run) &
BACKEND_PID=$!

# Start Frontend
echo "[INFO] Starting Frontend (Vite) on $FRONTEND_URL ..."
(cd "$FRONTEND" && npm run dev) &
FRONTEND_PID=$!

# Wait for frontend to respond (up to ~30 seconds)
echo "[INFO] Waiting for the web app to become ready..."
for _ in $(seq 1 15); do
  if curl -fsS --max-time 2 "$FRONTEND_URL" >/dev/null 2>&1; then
    break
  fi
  sleep 2
done

# Open browser
echo "[INFO] Opening $FRONTEND_URL ..."
if command -v xdg-open >/dev/null 2>&1; then
  xdg-open "$FRONTEND_URL" >/dev/null 2>&1 &
elif command -v gnome-open >/dev/null 2>&1; then
  gnome-open "$FRONTEND_URL" >/dev/null 2>&1 &
else
  echo "[INFO] Open this URL manually in your browser: $FRONTEND_URL"
fi

echo
echo "[DONE] Both servers are running."
echo "       Frontend: $FRONTEND_URL"
echo "       Backend:  $BACKEND_HEALTH"
echo "       Press Ctrl+C to stop both servers."
echo

wait "$BACKEND_PID" "$FRONTEND_PID"
