# mast-releases

Signed, notarized DMG artifacts for [Mast](https://usemast.sh/).

This repository exists only to host public release binaries. The
source code for Mast is private; if you are here to download the app,
use one of these entry points instead:

- **Homebrew cask:** `brew install --cask leonhoulier/mast/mast`
- **Landing page:** https://usemast.sh/
- **Latest DMG (always current):**
  [releases/latest](https://github.com/leonhoulier/mast-releases/releases/latest)

Every release here is built from the private
[`leonhoulier/mast`](https://github.com/leonhoulier/mast) repo,
signed with a Developer ID, and notarized by Apple.

## Verify a download

SHA-256 sums are listed on each release page. After downloading:

```bash
shasum -a 256 ~/Downloads/Mast-1.1.0.dmg
# Compare against the sha256 on the release page.
```

## License

The Mast application itself is proprietary. The binaries hosted here
are redistributable under the standard Mast end-user terms shown on
first launch.
