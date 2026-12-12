# Omnix App Security Policy

## What to report

Please report suspected vulnerabilities affecting the latest published build or the current `main` branch. If you found the issue on an older build, include that version and whether you could reproduce it on a current build. The latest downloads are listed on [GitHub Releases](https://github.com/bibek200620/Omnix-App/releases/latest).

Examples include sign-in or session handling flaws, unintended access to workspace data, and problems with Omux pairing, terminal permissions, or app updates. Include whether the issue appears in the Omnix client, the hosted workspace, or the Omux Mac host. For a host-only issue, see the [Omux security policy](https://github.com/Omnix-hq/omux/blob/main/SECURITY.md).

## Report privately

1. On GitHub, open [Security Advisories](https://github.com/bibek200620/Omnix-App/security/advisories) and select **Report a vulnerability** if private reporting is available.
2. If the button is unavailable, contact a project maintainer through an existing private channel. If you need a contact route, ask for one without posting vulnerability details.
3. Include the affected version or commit, platform, component, prerequisites, expected security boundary, and observed impact. Attach a minimal reproduction using a test account, device, or workspace you control. Redact tokens, pairing links, credentials, and private data.

[GitHub's private vulnerability reporting guide](https://docs.github.com/en/code-security/how-tos/report-and-fix-vulnerabilities/report-privately)

## Coordinated disclosure

Keep follow-ups in the same private thread. Maintainers use that thread to request any missing details and coordinate a fix and disclosure when appropriate. Give the project time to investigate before sharing the details publicly.

For ordinary bugs and feature requests, use the [contribution guide](CONTRIBUTING.md).
