#!/usr/bin/env bash
#
# setup-vital-domain.sh — reach Vital at http://vital.local  (no port number)
#
#   sudo bash setup-vital-domain.sh             # install
#   sudo bash setup-vital-domain.sh uninstall   # revert everything
#
# What it does:
#   1. Renames the Mac's Bonjour name to "vital"   ->  http://vital.local
#   2. Adds a pf firewall redirect  80 -> 9999     (so the URL needs no :9999)
#   3. Installs a LaunchDaemon so the redirect survives reboots
#
# Your Vital server keeps running unprivileged on port 9999 exactly as before;
# pf just transparently maps inbound :80 to :9999.
#
set -euo pipefail

NAME="vital"
APP_PORT=9999
ANCHOR_FILE="/etc/pf.anchors/vital"
PLIST="/Library/LaunchDaemons/com.vital.pf.plist"
PF_CONF="/etc/pf.conf"
NAME_BAK="/etc/vital.localhostname.bak"

if [ "$(id -u)" -ne 0 ]; then
  echo "Please run with sudo:  sudo bash $0 ${1:-}" >&2
  exit 1
fi

uninstall() {
  echo "Reverting Vital domain setup…"
  if [ -f "$NAME_BAK" ]; then
    scutil --set LocalHostName "$(cat "$NAME_BAK")"
    rm -f "$NAME_BAK"
    echo "  ✓ Bonjour name restored"
  fi
  if grep -q '"vital"' "$PF_CONF" 2>/dev/null; then
    grep -v '"vital"' "$PF_CONF" > "${PF_CONF}.tmp" && mv "${PF_CONF}.tmp" "$PF_CONF"
    echo "  ✓ pf.conf cleaned"
  fi
  rm -f "$ANCHOR_FILE"
  if [ -f "$PLIST" ]; then
    launchctl bootout system "$PLIST" 2>/dev/null || launchctl unload -w "$PLIST" 2>/dev/null || true
    rm -f "$PLIST"
    echo "  ✓ LaunchDaemon removed"
  fi
  pfctl -f "$PF_CONF" 2>/dev/null || true
  echo "Done — port-80 redirect removed; Vital still on :$APP_PORT."
}

install() {
  # 1) Bonjour name -> vital.local  (back up the old name first, once)
  [ -f "$NAME_BAK" ] || scutil --get LocalHostName > "$NAME_BAK" 2>/dev/null || true
  scutil --set LocalHostName "$NAME"
  echo "✓ Bonjour name set: $NAME.local"

  # 2) pf redirect 80 -> APP_PORT
  printf 'rdr pass inet proto tcp from any to any port 80 -> 127.0.0.1 port %s\n' "$APP_PORT" > "$ANCHOR_FILE"
  echo "✓ Redirect rule written: $ANCHOR_FILE"

  # link our anchor into the main ruleset (idempotent, correct pf ordering:
  #   rdr-anchor goes in the translation section, load anchor at the end)
  if ! grep -q 'rdr-anchor "vital"' "$PF_CONF"; then
    cp "$PF_CONF" "${PF_CONF}.vital.bak"
    awk '
      { print }
      /^rdr-anchor "com.apple\/\*"/ { print "rdr-anchor \"vital\"" }
      /^load anchor "com.apple"/    { print "load anchor \"vital\" from \"/etc/pf.anchors/vital\"" }
    ' "${PF_CONF}.vital.bak" > "$PF_CONF"
    echo "✓ Linked into $PF_CONF (backup: ${PF_CONF}.vital.bak)"
  fi

  # validate before enabling, so a bad edit can't break networking
  if ! pfctl -nf "$PF_CONF" 2>/dev/null; then
    echo "✗ pf.conf failed validation — restoring backup" >&2
    [ -f "${PF_CONF}.vital.bak" ] && cp "${PF_CONF}.vital.bak" "$PF_CONF"
    exit 1
  fi

  # 3) enable pf now
  pfctl -ef "$PF_CONF" 2>/dev/null || true
  echo "✓ pf enabled — port 80 now forwards to $APP_PORT"

  # 4) persist across reboots (pf is NOT auto-enabled at boot on macOS)
  cat > "$PLIST" <<PLISTEOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>com.vital.pf</string>
  <key>RunAtLoad</key><true/>
  <key>ProgramArguments</key>
  <array>
    <string>/sbin/pfctl</string>
    <string>-ef</string>
    <string>/etc/pf.conf</string>
  </array>
  <key>StandardErrorPath</key><string>/var/log/vital-pf.log</string>
</dict>
</plist>
PLISTEOF
  chown root:wheel "$PLIST"; chmod 644 "$PLIST"
  launchctl bootout system "$PLIST" 2>/dev/null || true
  launchctl bootstrap system "$PLIST" 2>/dev/null || launchctl load -w "$PLIST" 2>/dev/null || true
  echo "✓ Redirect will persist across reboots"

  echo
  echo "🎉 Done!  Make sure Vital is running (type: 9999), then from any"
  echo "   device on your Wi-Fi open:  http://$NAME.local"
}

case "${1:-install}" in
  uninstall|remove|revert) uninstall ;;
  *) install ;;
esac
