<div align="center">
  <img src="src-tauri/icons/128x128.png" width="88" height="88" alt="Omnix blue app logo">

# Omnix App

**The workspace app for engineering teams.**

[Download](#download) · [Screenshots](#screenshots) · [Build from source](#build-from-source) · [Contribute](CONTRIBUTING.md) · [Website](https://www.omni-x.co.in/)

![Platforms: macOS, Windows, Android, and iOS](https://img.shields.io/badge/platforms-macOS%20%7C%20Windows%20%7C%20Android%20%7C%20iOS-9bbce6?style=flat-square)
![Built with Tauri and Rust](https://img.shields.io/badge/built%20with-Tauri%20%2B%20Rust-a3cdb5?style=flat-square)
[![MIT License](https://img.shields.io/badge/license-MIT-d6bf96?style=flat-square)](LICENSE)

</div>

Omnix gives engineering teams one workspace for technical documents, discussions, decisions, and tasks. Search your team's sources, ask questions about them, and open the evidence behind an answer. On Android and iOS, switch to **Omux** to work with terminal sessions running on your Mac.

## Try Omnix

1. **Choose how to start.** Open the [web workspace](https://www.omni-x.co.in/) in your browser, or check [GitHub Releases](https://github.com/bibek200620/Omnix-App/releases) for an Apple silicon macOS DMG or an Android ARM64 debug APK. For Windows, iOS, other architectures, or development builds, follow the [build guide](docs/build.md). See [Download](#download) for platform requirements and checksum information.
2. **Sign in and select a workspace.** You need an Omnix account and access to a workspace. If you are trying the app with a team, ask a workspace administrator for access before starting.
3. **Try one task.** Choose a workspace containing a sample runbook or another non-sensitive source. Ask a question about that source in chat, then open a linked source from the answer and compare it with the original. If you cannot find a workspace or a source, check with the workspace administrator before continuing.

## Screenshots

<p align="center">
  <img src="docs/screenshots/desktop-home.png" width="100%" alt="Omnix running on macOS with the Engineering workspace, chat composer, recent work, and items that need attention">
</p>

| Android home | Android workspace switcher |
| :---: | :---: |
| <img src="docs/screenshots/android-home.png" width="290" alt="Omnix running on Android with the Engineering workspace, recent chats, decisions, tasks, and bottom navigation"> | <img src="docs/screenshots/android-workspaces.png" width="290" alt="The Android app showing the Engineering workspace and its subspaces in the workspace switcher"> |

Captured from the running macOS client and Android emulator using a local sample workspace.

<details>
<summary>Desktop chat and source inspector</summary>

![Omnix running on macOS with a chat answer and its supporting source open](docs/screenshots/desktop-chat.png)

</details>

## Download

Open [GitHub Releases](https://github.com/bibek200620/Omnix-App/releases) to see which packages are available for each version. When a release includes `SHA256SUMS.txt`, you can compare it with the checksum of the file you downloaded.

| Platform | How to get it |
| --- | --- |
| macOS | Download the Apple silicon DMG when attached to the release. For other local builds, follow the [macOS build guide](docs/build.md#macos). |
| Android 8.0 or later | Releases can include an ARM64 APK, such as `omnix-android-debug.apk`. For USB installation or an emulator build, follow the [Android build guide](docs/build.md#android). |
| Windows | Build the NSIS installer using the [Windows build guide](docs/build.md#windows). |
| iOS 17 or later | Build with Xcode on a Mac and configure device signing. See the [iOS build guide](docs/build.md#ios). |
| Web | [Open the hosted workspace](https://www.omni-x.co.in/) in your browser. |

## Use Omnix

Sign in and choose a workspace. Search for a runbook, decision, or discussion, or ask a question in chat and open the linked sources when the answer includes them. Use Inbox to follow mentions and return to work that needs your attention. Track tasks in a list or on a board.

On mobile, tap the workspace name to switch spaces and expand a parent workspace to see its subspaces. Android launcher shortcuts can open chat, Search, or Omux directly.

## Connect your phone to Omux

[Omux](https://github.com/bibek200620/omux) runs the terminal sessions on your Mac.

1. On the Mac, open **Mobile Access**, enable it, and create an invitation. Choose an address your phone can reach on your local network or through Tailscale.
2. On your phone, open the app mode menu at the top left, choose **Omux**, and select **Add device**. Scan the QR code or paste the invitation link.
3. Enter the phone's confirmation code in **Mobile Access** on your Mac. Open a paired terminal from the phone.

On Android, the Agent inbox shows paired terminals that need attention. For network setup and pairing permissions, see the [Omux pairing guide](https://github.com/bibek200620/omux/blob/main/docs/user-guide.md#pair-a-phone).

To start the CLI from a terminal, install it on the Mac and choose **Options → Start Omnix CLI** on the phone. [Omnix CLI](https://github.com/bibek200620/Omnix-CLI)

## Build from source

Install Node.js with npm, Rust **1.92 or later**, and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your platform.

```sh
git clone https://github.com/bibek200620/Omnix-App.git
cd Omnix-App
npm ci
npm test
```

Run `npm run tauri -- dev` to open the desktop client while developing. For mobile SDKs, build commands, artifact locations, and signing, use the [build guide](docs/build.md). The test suite uses local loopback for desktop sign-in checks. Live workspace features require an Omnix account and access to the hosted workspace.

## Repository layout

| Path | What lives there |
| --- | --- |
| [`src-tauri/src/`](src-tauri/src/) | Rust application, workspace UI, and hosted API integration |
| [`src-tauri/gen/android/`](src-tauri/gen/android/) | Android project, device integration, and Omux screens |
| [`src-tauri/gen/apple/`](src-tauri/gen/apple/) | iOS project and the local OmuxSessions Swift package |
| [`shell/`](shell/) | Bundled sign-in handoff and offline pages |
| [`docs/design-handoff/`](docs/design-handoff/README.md) | UI examples and screen catalog |
| [`scripts/`](scripts/) | Maintainer tools for managed notifications and backend migration |

The Tauri client uses the hosted Omnix API for sign-in, chat, and collaboration. Supabase manages accounts and workspace records. Firebase supports Android notifications and optional storage for selected Inbox data. Omux on the Mac provides the terminal host. [Backend guide](docs/backend.md)

## Contribute

Documentation, bug reports, accessibility fixes, and code changes are welcome. Use the [contribution guide](CONTRIBUTING.md) for setup, verification, and pull requests, and the [Code of Conduct](CODE_OF_CONDUCT.md) for community expectations.

Explore the [open-source issue drafts](docs/open-source-issues.md). Thanks to everyone who helps improve the app. [Contributor credits](CONTRIBUTORS.md)

For ordinary bugs and feature requests, use [GitHub Issues](https://github.com/bibek200620/Omnix-App/issues). For vulnerabilities, follow the [private reporting process](SECURITY.md).

## License

Omnix App project code is licensed under [MIT](LICENSE). Bundled assets and dependencies retain their own license terms. [Third-party notices](THIRD_PARTY_NOTICES.md)
