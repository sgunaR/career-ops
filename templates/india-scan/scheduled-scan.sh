#!/bin/bash
# Daily India scan (macOS), started by the LaunchAgent install-schedule.sh creates:
# at SCAN_SLOT (default 20:30) and at login. At login it only runs if the latest slot was missed.
#   bash local/india-scan/scheduled-scan.sh --status     show whether a scan is due
# Tests: SCAN_ARGS="--board hirist --dry-run" SCAN_STATE_DIR=/some/dir SCAN_NOW=<epoch>
set -u
export PATH="${PATH:-}:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
cd "$(dirname "$0")/../.." || exit 1
STATE="${SCAN_STATE_DIR:-local/logs}"
STAMP="$STATE/scheduled-scan.last"
SLOT="${SCAN_SLOT:-20:30}:00"
mkdir -p "$STATE"

now=${SCAN_NOW:-$(date +%s)}
due=$(date -j -f '%Y-%m-%d %H:%M:%S' "$(date -r "$now" +%F) $SLOT" +%s)
if [ "$now" -lt "$due" ]; then
  due=$(date -j -f '%Y-%m-%d %H:%M:%S' "$(date -r "$now" -v-1d +%F) $SLOT" +%s)
fi
last=$(cat "$STAMP" 2>/dev/null || echo 0)
if [ "${1:-}" = "--status" ]; then
  echo "latest slot: $(date -r "$due" '+%F %H:%M') | last scan: $(date -r "$last" '+%F %H:%M') | due: $([ "$last" -lt "$due" ] && echo yes || echo no)"
  exit 0
fi
[ "$last" -ge "$due" ] && exit 0

LOG="$STATE/scheduled-scan-$(date +%Y-%m-%d-%H%M%S).log"
exec >>"$LOG" 2>&1
echo "[scheduled-scan] start $(date)"

# After a wake or login the network can take a moment.
for _ in $(seq 1 24); do route -n get default >/dev/null 2>&1 && break; sleep 5; done
# The boards share one Chrome profile: never run beside a manual scan.
while pgrep -f 'local/india-scan/run\.mjs' >/dev/null; do echo "waiting for another india-scan"; sleep 60; done

started=$(date +%s)
# -i: no idle sleep while scanning; the screen may still turn off.
# shellcheck disable=SC2086
caffeinate -i node local/india-scan/run.mjs ${SCAN_ARGS:---all --max-pages 5}
code=$?
echo "[scheduled-scan] exit $code $(date)"
# The summary prints only when results were collected; otherwise the next login retries.
grep -q '^India scan — ' "$LOG" && echo "$started" > "$STAMP"
exit $code
