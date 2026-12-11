# Build and run Omnix App

Install Node.js with npm, Rust 1.92 or newer, and the native dependencies for your target in the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/). Run the commands below from the repository root unless noted otherwise.

```sh
npm ci
npm test
```

The Rust tests use local loopback for desktop sign-in checks. To iterate on the desktop client without packaging it, run `npm run tauri -- dev`. The client opens the hosted Omnix workspace. Use an authorized test account when exercising workspace changes.

## macOS

Install the Xcode Command Line Tools for desktop development or full Xcode if you are also building for iOS.

```sh
npm run tauri -- build --debug --bundles app -- --locked
open src-tauri/target/debug/bundle/macos/Omnix.app
```

## Windows

Build on Windows with the Microsoft C++ Build Tools and WebView2 installed.

```powershell
npm run tauri -- build --bundles nsis -- --locked
```

The installer is under `src-tauri/target/release/bundle/nsis/` with the default Cargo target directory.

## Android

Use Android Studio or the Android command-line tools, a supported JDK, and the Android SDK and NDK. Install the SDK platform declared by `compileSdk` in the [Gradle configuration](../src-tauri/gen/android/app/build.gradle.kts). The app runs on Android 8.0 (API 26) and later. Set `ANDROID_HOME` and `NDK_HOME` as described in the [Android prerequisites](https://v2.tauri.app/start/prerequisites/#android).

Before the ARM64 build, run the read-only prerequisite check from the repository root with Python 3:

```sh
python3 scripts/check_android_prerequisites.py
```

It checks for a JDK with `javac` 17 or newer, the SDK platform declared in Gradle, the NDK directory, and the installed ARM64 Rust target. Missing prerequisites are reported with suggested fixes and a nonzero exit status. This is a preflight check, not a substitute for a full build.

Run the checker’s synthetic-environment tests with `python3 -m unittest discover -s scripts -p test_check_android_prerequisites.py`.

```sh
rustup target add aarch64-linux-android
npm run tauri -- android build --debug --apk --target aarch64
adb install -r src-tauri/gen/android/app/build/outputs/apk/universal/debug/app-universal-debug.apk
```

The debug build uses `in.co.omnix.workspace.debug`. If more than one device is connected, use `adb -s SERIAL install -r` with the APK path above. For an emulator with a different CPU architecture, choose the matching Tauri Android target.

On Android, **Omux → Account → Remote access → Connect Tailscale automatically** uses the installed Tailscale app to start the VPN when Omnix opens. Tailscale stays connected in the background. On iPhone, create an **App** automation in Shortcuts that runs Tailscale **Connect** when Omnix opens. If you previously set up a **Disconnect** automation when Omnix closes, disable it to keep the VPN available to other apps. [Tailscale Shortcuts actions](https://tailscale.com/docs/features/mac-ios-shortcuts/#tailnet-management)

Firebase Messaging setup is optional for compiling the client. Use the [backend guide](backend.md#android-notifications) when testing Firebase-backed notifications.

## iOS

Use macOS with full Xcode and its iOS SDK. Open the [checked-in Xcode project](../src-tauri/gen/apple/omnix.xcodeproj/project.pbxproj) to configure the development team and signing for a device build. The deployment target is iOS 17.

```sh
rustup target add aarch64-apple-ios
npm run tauri -- ios build
```

Regenerate the Xcode project with `xcodegen generate --spec src-tauri/gen/apple/project.yml` when you change its specification. The local OmuxSessions package is included in the repository.

## Sign-in and distribution

The app follows Omnix's hosted sign-in flow. Desktop Google sign-in uses the system browser and a temporary loopback callback. Android uses Chrome Auth Tabs, and iOS uses Authentication Services. Both mobile Google flows require the existing Supabase redirect allowlist entry `in.co.omnix.workspace://auth/callback`.

Follow the target platform's signing and distribution requirements before distributing a production build. The commands above cover source builds and local testing.

## Notify installed users of an update

Set `OMNIX_UPDATE_REPOSITORY` to a **public** GitHub distribution repository in `owner/repository` form when building. This is required when the default `bibek200620/Omnix-App` repository is private. Users need one install of a build configured for that repository.

On later launches, Omnix checks the distribution repository’s latest stable release. Publish a GitHub Release tagged `vMAJOR.MINOR.PATCH` and attach the matching file before making it the latest release. A branch push leaves the installed app version unchanged.

| Installed build | Release asset |
| --- | --- |
| Android release APK | `omnix-android.apk` |
| Android debug APK | `omnix-android-debug.apk` |
| iOS App Store release | `omnix-ios-store.txt` |
| macOS Apple silicon | `omnix-macos-arm64.dmg` |
| macOS Intel | `omnix-macos-x64.dmg` |
| Windows x64 | `omnix-windows-x64-setup.exe` |

Set the same version in `src-tauri/Cargo.toml` and `src-tauri/tauri.conf.json` before building.

### Android updates from GitHub

For a production APK, supply an existing release keystore through `OMNIX_ANDROID_KEYSTORE` (absolute path), `OMNIX_ANDROID_STORE_PASSWORD`, `OMNIX_ANDROID_KEY_ALIAS`, and `OMNIX_ANDROID_KEY_PASSWORD`. Use the same release key and package ID for every update. Set `OMNIX_ANDROID_VERSION_CODE` to an integer higher than the preceding release.

```sh
OMNIX_ANDROID_VERSION_CODE=1005 npm run tauri -- android build --apk --target aarch64
```

Verify the signed APK with `apksigner verify --print-certs` and attach it to the release as `omnix-android.apk`. Publish compatible APKs only. Debug installs have a different app ID and can update from `omnix-android-debug.apk` when the new APK is signed with their original debug key. Users moving to the production app need an initial install of that app.

Omnix checks when brought to the foreground. A blue dot beside the profile button and a row in Inbox indicate a new version. **More → App updates** has manual checking, download progress, and **Automatically download updates**, which is off by default. If enabled, Android also checks approximately every four hours when it has a connection and can schedule the task. Downloads continue through Android’s Download Manager. Omnix checks the GitHub SHA-256 digest, package ID, signer, and version code before offering the APK to Android’s installer. Users confirm installation through Android. [Android background scheduling](https://developer.android.com/develop/background-work/background-tasks/persistent/getting-started/define-work)

### iPhone and desktop updates

For iPhone, first make the build available through the App Store or TestFlight. Attach `omnix-ios-store.txt` containing the HTTPS App Store product URL or TestFlight invitation URL to the matching GitHub release. Omnix shows the blue dot and opens that Apple page when tapped. **More → App updates** includes instructions for enabling automatic downloads through the relevant Apple service. [Apple App Store update settings](https://support.apple.com/en-us/102629) · [TestFlight](https://developer.apple.com/testflight/)

Desktop users see one popup per detected version. The notice stays in Inbox and the left-side **Update** button opens the release details until they install that version or later.
