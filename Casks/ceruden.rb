cask "ceruden" do
  arch arm: "arm64", intel: "x64"

  version "1.4.226"
  # Updated from v1.4.226 SHA256SUMS.txt once published
  sha256 arm:   "77715223e9c5943b4c27aae690b47250002c300d6c473bcfc59821b9415d0f4f",
         intel: "87c9d7129794c282483bd7bca3e5af5a33692deb4f2ff993faced231b9256265"

  url "https://github.com/eoinforker/ceruden/releases/download/v#{version}/ceruden-macos-#{arch}.dmg"
  name "Ceruden"
  desc "Run all your coding agents side by side in isolated git worktrees"
  homepage "https://ceruden.com/"

  livecheck do
    url :url
    strategy :github_latest
  end

  # Let the in-app updater own updates between brew upgrades.
  auto_updates true
  depends_on macos: :ventura

  app "Ceruden.app"

  # Expose the bundled CLI launcher on PATH for headless and terminal workflows.
  binary "#{appdir}/Ceruden.app/Contents/Resources/bin/ceruden"

  # depends_on can't express 13.4, and Homebrew upgrades auto_updates casks past the in-app updater's macOS gate.
  preflight_steps do
    run "/bin/sh", args: [
      "-c",
      'case "$(/usr/bin/sw_vers -productVersion)" in 13|13.[0-3]|13.[0-3].*) ' \
      'echo "Ceruden needs macOS 13.4 or later. Update macOS to upgrade Ceruden." >&2; exit 1;; esac',
    ]
  end

  # Zap Ceruden state and Electron userData for a clean uninstall.
  zap trash: [
    "~/.ceruden",
    "~/Library/Application Support/Ceruden",
    "~/Library/Caches/com.ceruden.app",
    "~/Library/Caches/com.ceruden.app.ShipIt",
    "~/Library/HTTPStorages/com.ceruden.app",
    "~/Library/Preferences/com.ceruden.app.plist",
    "~/Library/Saved Application State/com.ceruden.app.savedState",
  ]

  caveats <<~EOS
    Early preview builds are not yet Apple-notarized.
    If macOS says it cannot verify Ceruden on first launch, open:
      System Settings -> Privacy & Security -> Open Anyway
    Or clear the quarantine attribute after installing:
      xattr -dr com.apple.quarantine /Applications/Ceruden.app
  EOS
end
