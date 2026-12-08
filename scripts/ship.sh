#!/usr/bin/env bash
# ship.sh — build the Vital APK and install it IN PLACE on the attached phone, refusing at
# every step that could cost the phone its data. Android only accepts an update signed by
# the same key as the installed app; anything else ends in "uninstall" = data gone.
#
#   npm run ship                    # sync + build + verify + install on the attached phone + copy to public/vital.apk
#   npm run ship -- --no-install    # everything except the adb install   (NO_INSTALL=1 npm run ship also works)
#   npm run ship -- --no-snapshot   # install without the run-as data snapshot (for ROMs that refuse run-as)
set -euo pipefail

die() { echo "✗ $*" >&2; exit 1; }
say() { echo "▸ $*"; }
usage() { sed -n '2,8p' "$0"; }

INSTALL=1; SNAPSHOT=1
[[ "${NO_INSTALL:-}" == "1" ]] && INSTALL=0
[[ "${VITAL_SKIP_SNAPSHOT:-}" == "1" ]] && SNAPSHOT=0
for arg in "$@"; do
  case "$arg" in
    --no-install) INSTALL=0 ;;
    --no-snapshot) SNAPSHOT=0 ;;
    -h|--help) usage; exit 0 ;;
    *) usage >&2; die "unknown argument: $arg  (note: 'npm run ship -- --no-install' needs the '--')" ;;
  esac
done

cd "$(dirname "$0")/.."
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT

EXPECTED_SHA256="14161fa6b911a8158fca152bed8b12779f3e03fc8291e35e6b128511ec199fad"   # the phone's signer
PKG="io.github.eva240722997.vital"
APK="android/app/build/outputs/apk/debug/app-debug.apk"
# The Capacitor Android library compiles with source release 21. A JAVA_HOME exported for
# another project (an older JDK) must not win — the build dies with "invalid source
# release: 21" — so anything below 21, or unset, falls back to the Homebrew JDK 21.
JDK21="/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home"
java_major() { "$1/bin/java" -version 2>&1 | sed -n 's/.*version "\([0-9]*\).*/\1/p' | head -1; }
HAVE="$(java_major "${JAVA_HOME:-/nonexistent}" 2>/dev/null || true)"
if [[ "${HAVE:-0}" -lt 21 ]]; then
  [[ -z "${JAVA_HOME:-}" ]] || say "JAVA_HOME is JDK ${HAVE:-?} — building with JDK 21 instead"
  export JAVA_HOME="$JDK21"
fi
export ANDROID_HOME="${ANDROID_HOME:-/opt/homebrew/share/android-commandlinetools}"
BT="$ANDROID_HOME/build-tools/$(ls "$ANDROID_HOME/build-tools" | sort -V | tail -1)"
ADB="$ANDROID_HOME/platform-tools/adb"
signer() { "$BT/apksigner" verify --print-certs "$1" | awk '/certificate SHA-256 digest/ {print $NF}' | head -1; }

# 0. the key must be the backed-up one (build.gradle refuses to build without it; this is the early, readable error)
KS="${VITAL_KEYSTORE:-$(grep -E '^VITAL_KEYSTORE=' ~/.gradle/gradle.properties 2>/dev/null | cut -d= -f2- || true)}"
[[ -n "$KS" && -f "$KS" ]] || die "signing keystore missing (VITAL_KEYSTORE in ~/.gradle/gradle.properties). Restore it from backup — never create a new one."
grep -q 'targetSdkVersion = 34' android/variables.gradle || die "targetSdkVersion is no longer 34 (did something run 'cap migrate'?) — see README"
if [[ $SNAPSHOT -eq 1 ]] && command -v git >/dev/null && git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  git check-ignore -q backups/ || die "backups/ is not git-ignored — refusing to write phone data snapshots into the tree"
fi

# 1. sync web assets + build
say "cap sync + gradle assembleDebug"
npx cap sync android
( cd android && ./gradlew assembleDebug -q )

# 2. verify the artifact before it goes anywhere near the phone
[[ -f "$APK" ]] || die "no APK at $APK"
GOT="$(signer "$APK")"
[[ "$GOT" == "$EXPECTED_SHA256" ]] || die "APK signer $GOT ≠ expected $EXPECTED_SHA256 — DO NOT INSTALL (the phone would refuse it, and uninstalling loses the data)"
BADGING="$("$BT/aapt2" dump badging "$APK")"
echo "$BADGING" | grep -q "package: name='$PKG'" || die "applicationId changed — refusing"
echo "$BADGING" | grep -q "targetSdkVersion:'34'" || die "targetSdk is not 34 — refusing"
VC="$(echo "$BADGING" | sed -n "s/.*versionCode='\([0-9]*\)'.*/\1/p" | head -1)"
VN="$(echo "$BADGING" | sed -n "s/.*versionName='\([^']*\)'.*/\1/p" | head -1)"
if unzip -l "$APK" | grep -qE 'assets/public/(.*\.apk$)'; then die "APK contains files that must not ship (nested apk)"; fi
say "APK ok: $VN (versionCode $VC), signer ${GOT:0:12}…"

# 3. the phone
PHONE=0; SNAP=""; POSTFAIL=""
if [[ $INSTALL -eq 1 ]]; then
  if ADB_ERR="$("$ADB" get-state 2>&1 >/dev/null)"; then PHONE=1
  else
    ADB_ERR="$(echo "$ADB_ERR" | grep -v '^\* daemon' | tr '\n' ' ' || true)"
    say "no usable phone via adb${ADB_ERR:+ ($ADB_ERR)} — skipping install. Accept the USB-debugging prompt / set ANDROID_SERIAL if one is attached; otherwise download http://<mac-ip>:9999/vital.apk on the phone and tap it (updates in place)."
  fi
fi
if [[ $PHONE -eq 1 ]]; then
  INST="$("$ADB" shell pm path "$PKG" 2>/dev/null | sed -n '1s/^package://p' | tr -d '\r' || true)"
  if [[ -n "$INST" ]]; then
    "$ADB" pull "$INST" "$TMP/installed.apk" >/dev/null || die "could not pull the installed APK to compare signers — fix adb and retry (manual fallback: adb install -r $APK)"
    CUR="$(signer "$TMP/installed.apk")"
    [[ "$CUR" == "$GOT" ]] || die "installed app is signed by $CUR, the new APK by $GOT — refusing; the update would fail and uninstalling loses the data"
    CURVC="$("$ADB" shell dumpsys package "$PKG" | sed -n 's/.*versionCode=\([0-9]*\).*/\1/p' | head -1 | tr -d '\r')"
    [[ -z "$CURVC" || "$VC" -ge "$CURVC" ]] || die "installed versionCode $CURVC is newer than this build's $VC — a downgrade would be refused; rebuild"
    say "installed: versionCode ${CURVC:-?}, same signer ✓"
    if [[ $SNAPSHOT -eq 1 ]]; then
      # stop the app first so the mirror can't change under us (the install kills it anyway)
      "$ADB" shell am force-stop "$PKG" >/dev/null 2>&1 || true
      mkdir -p backups
      SNAP="backups/CapacitorStorage-$(date +%Y%m%d-%H%M%S).xml"
      "$ADB" exec-out run-as "$PKG" cat shared_prefs/CapacitorStorage.xml > "$SNAP" || true
      if grep -q 'name="vital:data"' "$SNAP"; then
        say "phone data snapshot → $SNAP ($(wc -c < "$SNAP" | tr -d ' ') bytes)"
      else
        echo "run-as output was:" >&2; head -c 300 "$SNAP" >&2; echo >&2
        rm -f "$SNAP"; SNAP=""
        die "could not read the phone's data mirror (run-as) — refusing to install blind. If this ROM refuses run-as, re-run with --no-snapshot (the signer checks above still protect you)."
      fi
    else
      say "snapshot skipped (--no-snapshot)"
    fi
  else
    say "Vital is not installed on this phone yet — fresh install"
  fi
  say "adb install -r (in place — never uninstall)"
  "$ADB" install -r "$APK"
  if [[ -n "$SNAP" ]]; then
    AFTER="${SNAP%.xml}-after.xml"
    "$ADB" exec-out run-as "$PKG" cat shared_prefs/CapacitorStorage.xml > "$AFTER" || true
    if ! grep -q 'name="vital:data"' "$AFTER"; then
      rm -f "$AFTER"
      POSTFAIL="could not re-read the phone's data mirror after install (adb/run-as) — the install itself succeeded; open the app and check (pre-install snapshot: $SNAP)"
    elif cmp -s "$SNAP" "$AFTER"; then
      say "phone data unchanged after install ✓"; rm -f "$AFTER"
    else
      POSTFAIL="the phone's data mirror differs after install — diff $SNAP $AFTER and check the app before using it"
    fi
  fi
fi

# 4. copy for phone-side download (kept out of the APK itself by build.gradle's ignoreAssetsPattern),
#    plus a small manifest the web banner reads to show which build is on offer
cp "$APK" public/vital.apk
printf '{"version":"%s","versionCode":%s,"bytes":%s,"builtAt":"%s"}\n' "$VN" "$VC" "$(wc -c < "$APK" | tr -d ' ')" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > public/vital-apk.json
say "copied to public/vital.apk ($VN)"
[[ -z "$POSTFAIL" ]] || die "$POSTFAIL"
