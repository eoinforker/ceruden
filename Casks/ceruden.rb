cask "ceruden" do
  arch arm: "arm64", intel: "x64"

  version "1.4.228"
  sha256 arm:   "f6316f97f6f62025d00707b5122cd13843f65ec209916a32839a4b346e79dacd",
         intel: "ba65ef1b45dec933c5afec60418b5d36252cd0f4d6deb8b056a78218d11fffdc"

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
