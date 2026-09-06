# mast-releases

Signed, notarized installers and macOS update payloads for [Mast](https://usemast.sh/).

This repository hosts public release binaries and installer verification. The
source code for Mast is private; if you are here to download the app,
use one of these entry points instead:

- **Homebrew cask:** `brew install --cask leonhoulier/mast/mast`
- **Landing page:** https://usemast.sh/
- **Mast 1.4 release candidate:** [Download and beta instructions](https://usemast.sh/releases/beta/1.4.0/)
- **Homebrew beta:** `brew install --cask leonhoulier/mast/mast@beta`

The beta is opt-in. It does not promote the stable feed or stable cask.
Stable and beta share the application and preferences; uninstall an existing
Homebrew cask without `--zap` before switching between them.

Every release here is built from the private
[`leonhoulier/mast`](https://github.com/leonhoulier/mast) repo,
signed with a Developer ID, and notarized by Apple.

## Verify a download

SHA-256 sums are listed on each release page. After downloading:

```bash
shasum -a 256 ~/Downloads/Mast-1.4.0.dmg
# Compare against SHA256SUMS on the matching release page.
```

The DMG is the manual installer. The ZIP, both blockmaps, and `latest-mac.yml`
belong to the same source build and are supplied for updater verification.

## Packaged installer checks

[Verify packaged Mast](https://github.com/leonhoulier/mast-releases/actions/workflows/packaged-smoke.yml)
downloads the public DMG on fresh GitHub-hosted Apple Silicon and Intel Macs,
checks its hash, signature and notarization, then exercises onboarding, the main
screens and preference persistence. Receipts and screenshots are attached to
each run. These checks do not replace macOS 12, standard-user permission, or
second-device Tailscale acceptance.

The Mast application is proprietary; its source is not published in this repository.
