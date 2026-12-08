#!/usr/bin/env bash
# Start Vital on port 9999 (override with PORT=xxxx ./start.sh)
cd "$(dirname "$0")" || exit 1
PORT="${PORT:-9999}" exec node server.js
