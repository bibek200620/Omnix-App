"""Validate release metadata and assemble checksums for reviewed files."""

import argparse
import hashlib
import json
from pathlib import Path
import plistlib
import re
import sys
import tomllib

ROOT = Path(__file__).resolve().parents[1]
ASSETS = {
    "omnix-windows-x64-setup.exe",
    "omnix-macos-arm64.dmg",
    "omnix-android-debug.apk",
    "omnix-android.apk",
    "omnix-ios-store.txt",
    "LICENSE",
    "THIRD_PARTY_NOTICES.md",
}


def json_file(name):
    return json.loads((ROOT / name).read_text())


def check_versions():
    version = json_file("package.json")["version"]
    if not re.fullmatch(r"(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)", version):
        raise ValueError("The release version must be stable MAJOR.MINOR.PATCH.")

    npm_lock = json_file("package-lock.json")
    cargo = tomllib.loads((ROOT / "src-tauri/Cargo.toml").read_text())
    cargo_lock = tomllib.loads((ROOT / "src-tauri/Cargo.lock").read_text())
    apple = ROOT / "src-tauri/gen/apple"
    with (apple / "omnix_iOS/Info.plist").open("rb") as source:
        ios = plistlib.load(source)
    apple_project = (apple / "project.yml").read_text()
    gradle = (ROOT / "src-tauri/gen/android/app/build.gradle.kts").read_text()
    android_version = re.search(r'tauri\.android\.versionName", "([^"]+)"', gradle)
    android_build = re.search(r'environmentVariable\("OMNIX_ANDROID_VERSION_CODE"\)\s*\.orElse\("([0-9]+)"\)', gradle)
    if not android_version or not android_build:
        raise ValueError("Android release defaults are missing.")
    versions = {
        "npm lock": npm_lock["version"],
        "npm root lock": npm_lock["packages"][""]["version"],
        "Cargo manifest": cargo["package"]["version"],
        "Cargo lock": next(p["version"] for p in cargo_lock["package"] if p["name"] == "omnix"),
        "Tauri": json_file("src-tauri/tauri.conf.json")["version"],
        "Android": android_version[1],
        "iOS": ios["CFBundleShortVersionString"],
    }
    for file, value in versions.items():
        if value != version:
            raise ValueError(f"{file} version {value} differs from {version}.")
    build = int(android_build[1])
    if not 1006 < build <= 2_100_000_000:
        raise ValueError("Android version code must increase from published code 1006.")
    if (ios["CFBundleVersion"] != str(build)
            or f'CFBundleShortVersionString: "{version}"' not in apple_project
            or f'CFBundleVersion: "{build}"' not in apple_project):
        raise ValueError("The iOS plist and XcodeGen version or build number disagree.")
    return {"version": version, "tag": f"v{version}", "android_version_code": build}


def write_notices(directory):
    (directory / "LICENSE").write_bytes((ROOT / "LICENSE").read_bytes())
    notices = (ROOT / "THIRD_PARTY_NOTICES.md").read_text()
    for name, source in (
        ("Inter font license", "src-tauri/src/desktop_inter_license.txt"),
        ("Lucide and Feather license notices", "docs/licenses/lucide.txt"),
    ):
        license_text = (ROOT / source).read_text().rstrip()
        notices += f"\n## {name}\n\n~~~text\n{license_text}\n~~~\n"
    (directory / "THIRD_PARTY_NOTICES.md").write_text(notices, encoding="utf-8")


def write_checksums(directory):
    files = sorted(p for p in directory.iterdir() if p.name != "SHA256SUMS.txt")
    names = {p.name for p in files}
    if not {"LICENSE", "THIRD_PARTY_NOTICES.md"} <= names or not names & {
        "omnix-android-debug.apk", "omnix-android.apk", "omnix-macos-arm64.dmg",
        "omnix-windows-x64-setup.exe",
    }:
        raise ValueError("Include the license, third-party notices and at least one package.")
    if extra := names - ASSETS:
        raise ValueError(f"Unexpected release assets: {', '.join(sorted(extra))}")
    lines = []
    for path in files:
        if path.is_symlink() or not path.is_file() or path.stat().st_size == 0:
            raise ValueError(f"{path.name} must be a regular, non-empty file.")
        with path.open("rb") as source:
            checksum = hashlib.file_digest(source, "sha256").hexdigest()
        lines.append(f"{checksum}  {path.name}")
        print(f"{path.name}\t{path.stat().st_size}\t{checksum}", file=sys.stderr)
    (directory / "SHA256SUMS.txt").write_text("\n".join(lines) + "\n", encoding="ascii")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--tag", help="Require this tag to equal the source version.")
    parser.add_argument("--assets", type=Path, help="Write license notices and checksums for the verified packages in this directory.")
    args = parser.parse_args()
    try:
        release = check_versions()
        if args.tag and args.tag != release["tag"]:
            raise ValueError(f"Expected tag {release['tag']}, got {args.tag}.")
        if args.assets:
            for name in ("LICENSE", "THIRD_PARTY_NOTICES.md", "SHA256SUMS.txt"):
                if (args.assets / name).is_symlink():
                    raise ValueError(f"{name} must not be a symlink.")
            write_notices(args.assets)
            write_checksums(args.assets)
    except (ValueError, OSError) as error:
        parser.exit(1, f"{error}\n")
    print(json.dumps(release))


if __name__ == "__main__":
    main()
