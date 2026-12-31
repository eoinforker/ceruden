#!/bin/bash
# Remove only our install-owned symlink; preserve any unrelated /usr/bin/ceruden-ide.
set -e

# RPM passes an instance count; dpkg passes the package lifecycle action.
case "${1-}" in
  0 | remove | purge) ;;
  *) exit 0 ;;
esac

for link in /usr/bin/ceru /usr/bin/ceruden /usr/bin/cerufox /usr/bin/perient /usr/bin/ceruden-ide; do
  if [ -L "$link" ]; then
    target="$(readlink "$link" || true)"
    case "$target" in
      /opt/Ceruden/*|/opt/ceruden/*|/opt/Cerufox/*|/opt/cerufox/*|/opt/Perient/*|/opt/perient/*|/opt/Ceruden/*|/opt/ceruden-ide/*|/opt/ceruden/*)
        rm -f "$link"
        ;;
    esac
  fi
done

exit 0
