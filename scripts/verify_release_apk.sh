#!/usr/bin/env bash
set -euo pipefail

apk=${1:?APK required}
package=${2:?package identifier required}
version=${3:?version required}
code=${4:?version code required}
fingerprint=${5:?SHA-256 signing certificate fingerprint required}
: "${ANDROID_BUILD_TOOLS:?Set ANDROID_BUILD_TOOLS to the SDK build-tools directory}"

badging=$("$ANDROID_BUILD_TOOLS/aapt" dump badging "$apk")
grep -Fq "package: name='$package' versionCode='$code' versionName='$version'" <<<"$badging"
grep -qx "native-code: 'arm64-v8a'" <<<"$badging"
signers=$("$ANDROID_BUILD_TOOLS/apksigner" verify --print-certs "$apk")
actual=$(sed -n 's/^Signer #[0-9][0-9]* certificate SHA-256 digest: //p' <<<"$signers")
expected=$(tr -d ':' <<<"$fingerprint" | tr '[:upper:]' '[:lower:]')
if [[ "$actual" != "$expected" ]]; then
  echo "APK does not have exactly the expected signing certificate." >&2
  exit 1
fi
printf '%s %s (%s), ARM64, certificate %s\n' "$package" "$version" "$code" "$actual"
