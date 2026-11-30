#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

sdk=${ANDROID_SDK_ROOT:-${ANDROID_HOME:?Install the Android SDK and set ANDROID_HOME}}
tools="$sdk/build-tools/35.0.0"
platform="$sdk/platforms/android-35/android.jar"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/classes" "$work/dex" "$work/res/drawable" dist
cp public/gdg-mark.png "$work/res/drawable/gdg_mark.png"

"$tools/aapt2" compile --dir "$work/res" -o "$work/resources.zip"
"$tools/aapt2" link -I "$platform" --manifest android/AndroidManifest.xml \
  -A public -o "$work/unsigned.apk" "$work/resources.zip"
javac --release 8 -classpath "$platform" -d "$work/classes" android/MainActivity.java
mapfile -t classes < <(find "$work/classes" -name '*.class')
"$tools/d8" --lib "$platform" --min-api 24 --output "$work/dex" "${classes[@]}"
(cd "$work/dex" && zip -q -0 "$work/unsigned.apk" classes.dex)
"$tools/zipalign" -f 4 "$work/unsigned.apk" "$work/aligned.apk"

if [[ -n "${ANDROID_KEYSTORE_BASE64:-}" ]]; then
  printf '%s' "$ANDROID_KEYSTORE_BASE64" | base64 -d > "$work/key.jks"
else
  export ANDROID_KEYSTORE_PASSWORD=android
  export ANDROID_KEY_PASSWORD=android
  export ANDROID_KEY_ALIAS=gdg-recap
  keytool -genkeypair -noprompt -keystore "$work/key.jks" -storepass:env ANDROID_KEYSTORE_PASSWORD \
    -keypass:env ANDROID_KEY_PASSWORD -alias "$ANDROID_KEY_ALIAS" -keyalg RSA -keysize 2048 \
    -validity 3650 -dname "CN=GDG Recap Studio"
fi
"$tools/apksigner" sign --ks "$work/key.jks" --ks-key-alias "$ANDROID_KEY_ALIAS" \
  --ks-pass env:ANDROID_KEYSTORE_PASSWORD --key-pass env:ANDROID_KEY_PASSWORD \
  --out dist/GDG_Recap_Studio_Android.apk "$work/aligned.apk"
"$tools/apksigner" verify --verbose dist/GDG_Recap_Studio_Android.apk
"$tools/aapt2" dump badging dist/GDG_Recap_Studio_Android.apk | sed -n '1,8p'
