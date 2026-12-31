# Ceruden Homebrew Cask

This directory holds the official Homebrew Cask formula ([`ceruden.rb`](./ceruden.rb)) for installing Ceruden on macOS (Apple Silicon `arm64` and Intel `x64`) from GitHub Releases.

## Installing

Because `Casks/ceruden.rb` lives directly in `eoinforker/ceruden`, you can tap this repository and install in one line:

```bash
brew tap eoinforker/ceruden https://github.com/eoinforker/ceruden && brew install --cask ceruden
```

Or from a local checkout of this repository:

```bash
brew install --cask ./Casks/ceruden.rb
```

> **Unsigned preview builds:** Early preview builds are not yet Apple-notarized. If macOS blocks the first launch, open **System Settings -> Privacy & Security -> Open Anyway**, or run `xattr -dr com.apple.quarantine /Applications/Ceruden.app`.

## Updating on a new release

After publishing a new GitHub Release tag `vX.Y.Z` with `ceruden-macos-arm64.dmg`, `ceruden-macos-x64.dmg`, and `SHA256SUMS.txt`:

1. Fetch the release checksums:
   ```bash
   gh release download vX.Y.Z --repo eoinforker/ceruden -p SHA256SUMS.txt -O - | grep 'ceruden-macos-.*\.dmg$'
   ```
2. Update `version`, `sha256 arm:`, and `sha256 intel:` in [`ceruden.rb`](./ceruden.rb).
3. Validate syntax and release tests locally:
   ```bash
   ruby -c Casks/ceruden.rb
   pnpm vitest run config/scripts/electron-builder-release.test.mjs
   ```
4. On macOS, optionally run `brew audit --cask ./Casks/ceruden.rb`.
