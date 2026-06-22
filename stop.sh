#!/bin/bash

PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
PID_FILE="$PROJECT_DIR/.server.pid"
PORT=3000

GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
CYAN='\033[0;36m'
NC='\033[0m'

echo -e "${CYAN}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo -e "${CYAN}  Housivity Scraper — Stopping${NC}"
echo -e "${CYAN}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"

STOPPED=0

# Stop via PID file
if [ -f "$PID_FILE" ]; then
  PID=$(cat "$PID_FILE")
  if kill -0 "$PID" 2>/dev/null; then
    echo -e "   Stopping server (PID $PID)..."
    kill "$PID" 2>/dev/null
    sleep 1
    # Force kill if still running
    if kill -0 "$PID" 2>/dev/null; then
      kill -9 "$PID" 2>/dev/null
    fi
    echo -e "${GREEN}✓  Server stopped${NC}"
    STOPPED=1
  else
    echo -e "${YELLOW}⚠  PID $PID not running${NC}"
  fi
  rm -f "$PID_FILE"
fi

# Also kill anything still on port 3000
LEFTOVER=$(lsof -t -i:"$PORT" 2>/dev/null)
if [ -n "$LEFTOVER" ]; then
  kill "$LEFTOVER" 2>/dev/null
  STOPPED=1
fi

if [ $STOPPED -eq 0 ]; then
  echo -e "${YELLOW}⚠  No running server found${NC}"
else
  echo -e "   To restart: ${CYAN}./start.sh${NC}"
fi

echo -e "${CYAN}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
