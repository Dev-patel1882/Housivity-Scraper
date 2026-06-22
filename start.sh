#!/bin/bash

PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
PID_FILE="$PROJECT_DIR/.server.pid"
LOG_FILE="$PROJECT_DIR/.server.log"
PORT=3000

# Colors
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
CYAN='\033[0;36m'
NC='\033[0m'

echo -e "${CYAN}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo -e "${CYAN}  Housivity Scraper — Starting Up${NC}"
echo -e "${CYAN}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"

# Check if already running
if [ -f "$PID_FILE" ]; then
  OLD_PID=$(cat "$PID_FILE")
  if kill -0 "$OLD_PID" 2>/dev/null; then
    echo -e "${YELLOW}⚠  Server already running (PID $OLD_PID)${NC}"
    echo -e "   Open: ${GREEN}http://localhost:$PORT${NC}"
    exit 0
  else
    echo -e "${YELLOW}⚠  Stale PID file found, cleaning up...${NC}"
    rm -f "$PID_FILE"
  fi
fi

# Kill anything on port 3000
EXISTING=$(lsof -t -i:"$PORT" 2>/dev/null)
if [ -n "$EXISTING" ]; then
  echo -e "${YELLOW}⚠  Port $PORT in use — killing old process...${NC}"
  kill "$EXISTING" 2>/dev/null
  sleep 1
fi

cd "$PROJECT_DIR"

# Install dependencies if node_modules is missing
if [ ! -d "node_modules" ]; then
  echo -e "${YELLOW}📦  node_modules not found — running npm install...${NC}"
  npm install
  if [ $? -ne 0 ]; then
    echo -e "${RED}✗  npm install failed. Fix errors above and retry.${NC}"
    exit 1
  fi
  echo -e "${GREEN}✓  Dependencies installed${NC}"
fi

# Start server in background, log to file
nohup node server.js >> "$LOG_FILE" 2>&1 &
SERVER_PID=$!
echo "$SERVER_PID" > "$PID_FILE"

# Wait up to 5 seconds for server to accept connections
echo -ne "   Starting server "
for i in $(seq 1 10); do
  sleep 0.5
  if curl -s "http://localhost:$PORT/api/status" >/dev/null 2>&1; then
    echo -e "\n${GREEN}✓  Server is up (PID $SERVER_PID)${NC}"
    break
  fi
  echo -ne "."
  if [ $i -eq 10 ]; then
    echo -e "\n${RED}✗  Server didn't respond in time. Check logs:${NC}"
    echo -e "   tail -f $LOG_FILE"
    exit 1
  fi
done

echo ""
echo -e "   ${GREEN}http://localhost:$PORT${NC}"
echo -e "   Logs: ${CYAN}tail -f $LOG_FILE${NC}"
echo -e "   Stop: ${CYAN}./stop.sh${NC}"
echo -e "${CYAN}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
