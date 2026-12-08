#!/usr/bin/env bash
# ios.sh — build the Vital iOS app and put it on a simulator or the connected iPhone.
#
#   npm run ios                 # simulator: build, install and launch on a booted (or the newest) iPhone simulator
#   npm run ios -- device       # iPhone: signed build, installed in place over the existing app (data kept)
#   npm run ios -- build        # simulator build only (CI-style compile check)
#
# Device builds are signed with your Apple ID team: open ios/App/App.xcodeproj once, App target →
# Signing & Capabilities → Team, or export VITAL_IOS_TEAM=<10-char team id>. With a free Apple ID
# the install expires after 7 days; re-run `npm run ios -- device` (installing over it keeps the data).
# Never delete the app from the phone to "fix" an install — its data lives only inside it.
set -euo pipefail

die() { echo "✗ $*" >&2; exit 1; }
say() { echo "▸ $*"; }

MODE="${1:-sim}"
case "$MODE" in sim|device|build) ;; -h|--help) sed -n '2,12p' "$0"; exit 0 ;; *) die "unknown mode: $MODE (sim | device | build)" ;; esac

cd "$(dirname "$0")/.."
PROJ="ios/App/App.xcodeproj"
DD="ios/DerivedData"
BUNDLE="io.github.eva240722997.vital"
STAMP="$(date -u +%y%m%d%H)"   # same build-hour stamp the APK's versionCode uses
VERSION=(MARKETING_VERSION=1.0.0 CURRENT_PROJECT_VERSION="$STAMP")

say "cap sync ios"
npx cap sync ios

check_bundle() {
  local app="$1"
  [[ -d "$app/public" ]] || die "no web assets in $app"
  local leaked
  leaked="$(cd "$app/public" && ls -1 -- *.apk vital-apk.json 2>/dev/null || true)"
  [[ -z "$leaked" ]] || die "web-only files inside the app bundle: $leaked"
  say "bundle ok: $(defaults read "$PWD/$app/Info" CFBundleShortVersionString) ($(defaults read "$PWD/$app/Info" CFBundleVersion))"
}

if [[ "$MODE" == device ]]; then
  TEAM_ARGS=()
  [[ -n "${VITAL_IOS_TEAM:-}" ]] && TEAM_ARGS=(DEVELOPMENT_TEAM="$VITAL_IOS_TEAM")
  DEV="$(xcrun devicectl list devices 2>/dev/null | awk '/iPhone/ && /connected|available/ {for (i=1;i<=NF;i++) if ($i ~ /^[0-9A-F]{8}-[0-9A-F-]+$/) {print $i; exit}}')"
  [[ -n "$DEV" ]] || die "no iPhone found — plug it in (or pair it in Xcode → Window → Devices), unlock it, and turn on Settings → Privacy & Security → Developer Mode"
  say "xcodebuild (device, signed)"
  xcodebuild -project "$PROJ" -scheme App -configuration Debug -destination "generic/platform=iOS" \
    -derivedDataPath "$DD" -allowProvisioningUpdates "${VERSION[@]}" "${TEAM_ARGS[@]}" -quiet build \
    || die "device build failed — if it says 'requires a development team', set the Team in Xcode (see the top of this script)"
  APP="$DD/Build/Products/Debug-iphoneos/App.app"
  check_bundle "$APP"
  say "installing on $DEV (in place — the app's data stays)"
  xcrun devicectl device install app --device "$DEV" "$APP"
  xcrun devicectl device process launch --device "$DEV" "$BUNDLE" >/dev/null 2>&1 || say "installed — open Vital on the phone (first launch: Settings → General → VPN & Device Management → trust your Apple ID)"
  exit 0
fi

say "xcodebuild (simulator)"
xcodebuild -project "$PROJ" -scheme App -configuration Debug -sdk iphonesimulator \
  -destination "generic/platform=iOS Simulator" -derivedDataPath "$DD" "${VERSION[@]}" \
  CODE_SIGNING_ALLOWED=NO -quiet build
APP="$DD/Build/Products/Debug-iphonesimulator/App.app"
check_bundle "$APP"
[[ "$MODE" == build ]] && exit 0

SIM="$(xcrun simctl list devices booted | awk -F'[()]' '/iPhone/ {print $2; exit}')"
if [[ -z "$SIM" ]]; then
  SIM="$(xcrun simctl list devices available | awk -F'[()]' '/iPhone/ {id=$2} END {print id}')"
  [[ -n "$SIM" ]] || die "no iPhone simulator — install one: xcodebuild -downloadPlatform iOS"
  say "booting simulator $SIM"
  xcrun simctl boot "$SIM"
fi
open -a Simulator
xcrun simctl install "$SIM" "$APP"
xcrun simctl launch "$SIM" "$BUNDLE" >/dev/null
say "running on simulator $SIM"
