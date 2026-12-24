#!/bin/bash
# Install (or remove) the daily India scan LaunchAgent on this Mac.
#   bash local/india-scan/install-schedule.sh [--time HH:MM] [--print | --uninstall]
set -euo pipefail
LABEL="${SCHEDULE_LABEL:-io.career-ops.india-scan}"
SLOT="20:30"
MODE=install
while [ $# -gt 0 ]; do
  case "$1" in
    --time) SLOT="${2:-}"; shift ;;
    --print) MODE=print ;;
    --uninstall) MODE=uninstall ;;
    *) echo "Unknown option: $1" >&2; exit 1 ;;
  esac
  shift
done
[ "$(uname)" = Darwin ] || { echo "macOS only (uses launchd)." >&2; exit 1; }
[[ "$SLOT" =~ ^([01][0-9]|2[0-3]):[0-5][0-9]$ ]] || { echo "--time must be HH:MM (24h)" >&2; exit 1; }

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
RUNNER="$ROOT/local/india-scan/scheduled-scan.sh"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
DOMAIN="gui/$(id -u)"

if [ "$MODE" = uninstall ]; then
  launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
  rm -f "$PLIST"
  echo "Removed $LABEL"
  exit 0
fi

NODE="$(command -v node)" || { echo "node not found on PATH" >&2; exit 1; }
if [ "$MODE" = install ] && [ ! -f "$RUNNER" ]; then
  echo "Missing $RUNNER: run node templates/india-scan/bootstrap.mjs first." >&2
  exit 1
fi

TMP="$(mktemp)"
trap 'rm -f "$TMP"' EXIT
plutil -create xml1 "$TMP"
plutil -insert Label -string "$LABEL" "$TMP"
plutil -insert ProgramArguments -array "$TMP"
plutil -insert ProgramArguments.0 -string /bin/bash "$TMP"
plutil -insert ProgramArguments.1 -string "$RUNNER" "$TMP"
plutil -insert EnvironmentVariables -dictionary "$TMP"
plutil -insert EnvironmentVariables.PATH -string "$(dirname "$NODE"):/usr/bin:/bin:/usr/sbin:/sbin" "$TMP"
plutil -insert EnvironmentVariables.SCAN_SLOT -string "$SLOT" "$TMP"
plutil -insert StartCalendarInterval -dictionary "$TMP"
plutil -insert StartCalendarInterval.Hour -integer "$((10#${SLOT%:*}))" "$TMP"
plutil -insert StartCalendarInterval.Minute -integer "$((10#${SLOT#*:}))" "$TMP"
plutil -insert RunAtLoad -bool true "$TMP"
plutil -insert StandardErrorPath -string "$ROOT/local/logs/scheduled-scan.launchd.err" "$TMP"

if [ "$MODE" = print ]; then cat "$TMP"; exit 0; fi

mkdir -p "$ROOT/local/logs" "$(dirname "$PLIST")"
# First install: start with the next slot instead of scanning right away.
STAMP="$ROOT/local/logs/scheduled-scan.last"
[ -f "$STAMP" ] || date +%s > "$STAMP"
launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
cp "$TMP" "$PLIST"
chmod 644 "$PLIST"
launchctl bootstrap "$DOMAIN" "$PLIST"
echo "Scheduled the India scan daily at $SLOT ($LABEL)"
