#!/bin/sh
# capacitor:copy:after hook (runs after every `cap copy` / `cap sync`): keep web-only files
# that sit in public/ out of the iOS app bundle — the hand-copied APK and its
# version file. Android does the same with ignoreAssetsPattern in android/app/build.gradle.
[ "$CAPACITOR_PLATFORM_NAME" = ios ] || exit 0
cd "$CAPACITOR_ROOT_DIR/ios/App/App/public" || exit 1
rm -f -- *.apk vital-apk.json
