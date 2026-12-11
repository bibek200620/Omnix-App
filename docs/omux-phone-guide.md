# Connect Your Phone to Omux on a Mac

This walkthrough takes you from **Omux** mode in the Omnix mobile app (Android or iOS) to your first live terminal session running on a Mac.

## Which App Runs on Each Device

- **Mac:** Runs **Omux** (the host/backend that manages terminal sessions) and **Mobile Access** (the pairing and remote-access control panel).
- **Phone (Android 8.0+ or iOS 17+):** Runs the **Omnix** mobile app switched to **Omux** mode.

> **Paired Mac vs. Mac with an available terminal:**
> A **paired Mac** means your phone and Mac have completed the trust/pairing handshake in **Mobile Access**. A **Mac with an available terminal** means the Mac is reachable (on the same Wi-Fi, via Tailscale, or via account-based discovery) *and* has an active Omux terminal session ready to attach.

## Prerequisites

1. **Omux** installed and running on your Mac.
2. **Omnix** installed on your phone.
3. Network reachability between phone and Mac:
   - **Same Wi-Fi:** Use your Mac's local network address (LAN IP or `.local` hostname).
   - **Different networks / cellular:** Connect both devices to **Tailscale** and use the Mac's Tailscale IP or MagicDNS name.
   - **Account-based discovery (where supported):** Sign in with the same Omnix account on both the host and phone versions that support automatic host discovery.

## Step 1: Enable Mobile Access on Your Mac

1. Open **Mobile Access** on your Mac.
2. Enable **Mobile Access** and create a new **invitation**.
3. Choose the host address your phone can reach (local Wi-Fi address or Tailscale address).
4. Keep the generated QR code or invitation link ready (do not share live pairing codes, links, or host addresses publicly).

## Step 2: Pair Your Phone in Omux Mode

1. Open **Omnix** on your phone.
2. Tap the **app mode menu** at the top left and switch to **Omux**.
3. Tap **Add device**.
4. Either **scan the QR code** shown in Mobile Access on your Mac, or **paste the invitation link**.
5. Enter the phone's **confirmation code** back into **Mobile Access** on your Mac to complete pairing.

## Step 3: Open a Terminal on the Mac and Find It on Your Phone

1. On your Mac, open a terminal session in Omux.
2. On your phone (in **Omux** mode), select your newly paired Mac.
3. Locate the active terminal session and tap it to attach.
4. *(Optional)* To start the Omnix CLI from a paired terminal, install it on the Mac and choose **Options → Start Omnix CLI** on your phone.

## Platform Differences & Testing Notes

- **Android:** The Agent inbox highlights paired terminals that need attention, and Android launcher shortcuts can open Omux directly.
- **iOS:** Requires iOS 17 or later; pairing and terminal attachment follow the same QR/link flow (additional iOS-specific edge cases still need community verification).

---

*Feedback welcome: if you followed this guide as a new tester, please let us know which prerequisite you missed or what wording you would change.*
