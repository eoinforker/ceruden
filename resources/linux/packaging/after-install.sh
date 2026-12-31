#!/bin/bash
# deb/rpm must register ceru, ceruden, perient and ceruden-ide for headless hosts where the in-app installer cannot run.
# The shim resolves the app relative to itself, so a symlink works; discover the install directory
# because electron-builder sanitizes productName.
set -e

link_ceru="/usr/bin/ceru"
link_ceruden="/usr/bin/ceruden"
link_cerufox="/usr/bin/cerufox"
link_perient="/usr/bin/perient"
link_ceruden_ide="/usr/bin/ceruden-ide"

is_owned_link() {
  local target_link="$1"
  [ -L "$target_link" ] || return 1
  local link_target candidate candidate_target
  link_target="$(readlink -f -- "$target_link" 2>/dev/null || true)"
  for candidate in \
    /opt/Ceruden/resources/bin/ceruden-ide \
    /opt/ceruden/resources/bin/ceruden-ide \
    /opt/Cerufox/resources/bin/ceruden-ide \
    /opt/cerufox/resources/bin/ceruden-ide \
    /opt/Perient/resources/bin/ceruden-ide \
    /opt/perient/resources/bin/ceruden-ide \
    /opt/Ceruden/resources/bin/ceruden-ide \
    /opt/ceruden-ide/resources/bin/ceruden-ide \
    /opt/ceruden/resources/bin/ceruden-ide; do
    candidate_target="$(readlink -f -- "$candidate" 2>/dev/null || true)"
    if [ -n "$candidate_target" ] && [ "$link_target" = "$candidate_target" ]; then
      return 0
    fi
  done
  return 1
}

for dir in /opt/Ceruden /opt/ceruden /opt/Cerufox /opt/cerufox /opt/Perient /opt/perient /opt/Ceruden /opt/ceruden-ide /opt/ceruden; do
  # Never harden through a symlinked install root: chmod would dereference it and
  # strip permissions on whatever the link points at, outside the package tree.
  if [ -d "$dir" ] && [ ! -L "$dir" ]; then
    # Strip group/world write bits on upgrades: dpkg keeps the mode of every directory that already
    # exists, so a writable resources/ would still let any local user swap the app's code.
    chmod go-w "$dir" || true
    if command -v find >/dev/null 2>&1; then
      # Per-path -exec (never batched): find chmods each matched directory before reading its
      # entries, so a local user with write access cannot swap a child for a symlink between
      # find's lstat and the chmod — every ancestor is already hardened by then. -type d/f
      # keeps pre-planted symlinks out of the match set.
      find "$dir" -xdev \( -type d -o -type f \) \( -perm -020 -o -perm -002 \) -exec chmod go-w {} \; || true
    fi

    sandbox="$dir/chrome-sandbox"
    # Never follow a planted symlink: chmod 4755 through one would set setuid-root elsewhere.
    if [ -f "$sandbox" ] && [ ! -L "$sandbox" ]; then
      # Why: packaged Linux installs must leave Chromium's sandbox helper usable
      # on hosts where unprivileged user namespaces are unavailable.
      chmod 4755 "$sandbox" || true
    fi

    shim="$dir/resources/bin/ceruden-ide"
    if [ -d "$dir/resources" ] && [ ! -L "$dir/resources" ] &&
      [ -d "$dir/resources/bin" ] && [ ! -L "$dir/resources/bin" ] &&
      [ -f "$shim" ] && [ ! -L "$shim" ] && [ -x "$shim" ]; then
      # Only manage our own symlinks; never clobber unrelated /usr/bin binaries.
      for link in "$link_ceru" "$link_ceruden" "$link_cerufox" "$link_perient" "$link_ceruden_ide"; do
        if { [ ! -e "$link" ] && [ ! -L "$link" ]; } || is_owned_link "$link"; then
          ln -sfn -- "$shim" "$link"
        fi
      done
      break
    fi
  elif [ -L "$dir" ]; then
    echo "ceruden: $dir is a symlink; skipping sandbox and CLI setup" >&2
  fi
done

exit 0
