"""Read-only preflight check for the documented Android ARM64 build."""

import os
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
GRADLE = ROOT / "src-tauri/gen/android/app/build.gradle.kts"
TARGET = "aarch64-linux-android"


def command_output(args):
    try:
        return subprocess.check_output(args, stderr=subprocess.STDOUT, text=True, timeout=10).strip()
    except (OSError, subprocess.SubprocessError):
        return ""


def check(gradle_text, env=os.environ, run=command_output):
    results = []
    java_home = env.get("JAVA_HOME")
    java_bin = Path(java_home) / "bin" / ("javac.exe" if os.name == "nt" else "javac") if java_home else "javac"
    version = run([str(java_bin), "-version"])
    match = re.search(r"\bjavac\s+(\d+)", version)
    results.append((bool(match and int(match[1]) >= 17), "JDK 17 or newer (javac)",
                    "Install a supported JDK and set JAVA_HOME, or put javac on PATH."))

    sdk = env.get("ANDROID_HOME") or env.get("ANDROID_SDK_ROOT")
    match = re.search(r"^\s*compileSdk\s*=\s*(\d+)\s*(?://.*)?$", gradle_text, re.M)
    if match:
        api_level = match[1]
        platform = f"android-{api_level}"
        # The Android CI workflow installs API 37 under its full platform version.
        install_platform = {"37": "android-37.0"}.get(api_level, platform)
        installed = bool(sdk and any(
            (Path(sdk) / "platforms" / directory / "android.jar").is_file()
            for directory in (f"{platform}.0", platform)
        ))
        results.append((installed, f"Android SDK platform {platform}",
                        f'Set ANDROID_HOME and run sdkmanager --install "platforms;{install_platform}".'))
    else:
        results.append((False, "Android SDK platform", "Check compileSdk in app/build.gradle.kts."))

    ndk = env.get("NDK_HOME")
    installed = bool(ndk and (Path(ndk) / "source.properties").is_file()
                     and (Path(ndk) / "toolchains/llvm/prebuilt").is_dir())
    results.append((installed, "Android NDK", "Install an NDK with SDK Manager and set NDK_HOME to its directory."))

    targets = run(["rustup", "target", "list", "--installed"]).splitlines()
    results.append((TARGET in targets, f"Rust target {TARGET}", f"Run rustup target add {TARGET}."))
    return results


def main():
    try:
        gradle_text = GRADLE.read_text(encoding="utf-8")
    except OSError as exc:
        print(f"Cannot read {GRADLE}: {exc}", file=sys.stderr)
        return 1
    results = check(gradle_text)
    for ok, name, fix in results:
        print(f"{'OK' if ok else 'MISSING'}: {name}")
        if not ok:
            print(f"  {fix}")
    return 0 if all(ok for ok, _, _ in results) else 1


if __name__ == "__main__":
    sys.exit(main())
