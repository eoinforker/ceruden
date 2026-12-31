#!/usr/bin/env bash
# Ceruden one-line installer for macOS (Apple Silicon / Intel) and Linux (.AppImage / .deb).
# Usage:
#   curl -fsSL https://ceruden.com/install.sh | bash
# Optional environment variables:
#   CERUDEN_VERSION           Pin a release tag (e.g. v1.4.226 or 1.4.226). Default: latest release.
#   CERUDEN_LINUX_FORMAT      Linux package format: auto (default), appimage, or deb.
#   CERUDEN_INSTALL_DIR       Install directory for Linux AppImage (default: $HOME/.local/bin).
#   CERUDEN_APP_DIR           Install directory for macOS .app (default: /Applications, fallback: $HOME/Applications).
#   CERUDEN_DRY_RUN           Set to 1 (or pass --dry-run) to resolve and print the install plan without installing.
#   CERUDEN_ALLOW_UNVERIFIED  Set to 1 to continue if SHA256SUMS.txt or a SHA-256 tool is unavailable (mismatch still aborts).

set -euo pipefail

REPO="eoinforker/ceruden"
API_LATEST_URL="https://api.github.com/repos/${REPO}/releases/latest"
WEB_LATEST_URL="https://github.com/${REPO}/releases/latest"
RELEASES_BASE_URL="https://github.com/${REPO}/releases/download"

DRY_RUN="${CERUDEN_DRY_RUN:-0}"
ALLOW_UNVERIFIED="${CERUDEN_ALLOW_UNVERIFIED:-0}"
LINUX_FORMAT="${CERUDEN_LINUX_FORMAT:-auto}"
INSTALL_DIR="${CERUDEN_INSTALL_DIR:-${HOME}/.local/bin}"
APP_DIR="${CERUDEN_APP_DIR:-}"
REQUESTED_VERSION="${CERUDEN_VERSION:-}"

TMP_DIR=""
MOUNT_DIR=""

log() {
  printf '%s\n' "$*"
}

info() {
  printf '==> %s\n' "$*"
}

warn() {
  printf 'warning: %s\n' "$*" >&2
}

fail() {
  printf 'error: %s\n' "$*" >&2
  exit 1
}

usage() {
  cat <<'EOF'
Ceruden installer (macOS & Linux)

Usage:
  curl -fsSL https://ceruden.com/install.sh | bash
  curl -fsSL https://ceruden.com/install.sh | bash -s -- [--version v1.4.226] [--format appimage|deb] [--dry-run]

Options:
  --version <tag>       Install a specific release tag (e.g. v1.4.226)
  --format <fmt>        Linux format: auto, appimage, or deb
  --install-dir <dir>   Target directory for Linux AppImage (default: ~/.local/bin)
  --dry-run             Resolve version, asset URL, and checksum plan without installing
  -h, --help            Show this help message
EOF
}

cleanup() {
  local exit_code=$?
  if [[ -n "${MOUNT_DIR}" && -d "${MOUNT_DIR}" ]]; then
    if command -v hdiutil >/dev/null 2>&1; then
      hdiutil detach "${MOUNT_DIR}" -quiet >/dev/null 2>&1 || hdiutil detach "${MOUNT_DIR}" -force -quiet >/dev/null 2>&1 || true
    fi
  fi
  if [[ -n "${TMP_DIR}" && -d "${TMP_DIR}" ]]; then
    rm -rf "${TMP_DIR}"
  fi
  exit "${exit_code}"
}

trap cleanup EXIT INT TERM

parse_args() {
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --dry-run)
        DRY_RUN=1
        shift
        ;;
      --version)
        [[ $# -ge 2 ]] || fail "--version requires a value"
        REQUESTED_VERSION="$2"
        shift 2
        ;;
      --format)
        [[ $# -ge 2 ]] || fail "--format requires a value (auto, appimage, or deb)"
        LINUX_FORMAT="$2"
        shift 2
        ;;
      --install-dir)
        [[ $# -ge 2 ]] || fail "--install-dir requires a path"
        INSTALL_DIR="$2"
        shift 2
        ;;
      -h|--help)
        usage
        exit 0
        ;;
      *)
        fail "Unknown option: $1 (run with --help for usage)"
        ;;
    esac
  done
}

require_https_client() {
  if command -v curl >/dev/null 2>&1; then
    HTTP_CLIENT="curl"
  elif command -v wget >/dev/null 2>&1; then
    HTTP_CLIENT="wget"
  else
    fail "Neither curl nor wget was found. Install curl and try again."
  fi
}

https_get() {
  local url="$1"
  [[ "${url}" == https://* ]] || fail "Refusing non-HTTPS URL: ${url}"
  if [[ "${HTTP_CLIENT}" == "curl" ]]; then
    curl --proto '=https' --tlsv1.2 -fsSL \
      -H "User-Agent: ceruden-installer" \
      -H "Accept: application/vnd.github+json" \
      "${url}"
  else
    wget --https-only --secure-protocol=TLSv1_2 -qO- \
      --header="User-Agent: ceruden-installer" \
      --header="Accept: application/vnd.github+json" \
      "${url}"
  fi
}

https_download() {
  local url="$1"
  local dest="$2"
  [[ "${url}" == https://* ]] || fail "Refusing non-HTTPS download URL: ${url}"
  if [[ "${HTTP_CLIENT}" == "curl" ]]; then
    curl --proto '=https' --tlsv1.2 -fSL --retry 3 --retry-delay 1 \
      -H "User-Agent: ceruden-installer" \
      -o "${dest}" \
      "${url}"
  else
    wget --https-only --secure-protocol=TLSv1_2 --tries=3 \
      --header="User-Agent: ceruden-installer" \
      -O "${dest}" \
      "${url}"
  fi
}

normalize_version() {
  local raw="$1"
  raw="${raw#refs/tags/}"
  if [[ ! "${raw}" =~ ^v?[0-9]+\.[0-9]+\.[0-9]+([.-][0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$ ]]; then
    fail "Invalid CERUDEN_VERSION '${raw}'. Expected a version like v1.4.226."
  fi
  if [[ "${raw}" != v* ]]; then
    printf 'v%s' "${raw}"
  else
    printf '%s' "${raw}"
  fi
}

resolve_latest_version() {
  local tag=""
  local api_json=""

  if api_json="$(https_get "${API_LATEST_URL}" 2>/dev/null)"; then
    tag="$(printf '%s' "${api_json}" | grep -o '"tag_name"[[:space:]]*:[[:space:]]*"[^"]*"' | head -n 1 | sed 's/.*"tag_name"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/' || true)"
  fi

  # Fallback to GitHub's /releases/latest redirect if the unauthenticated API rate-limits.
  if [[ -z "${tag}" ]]; then
    local resolved_url=""
    if [[ "${HTTP_CLIENT}" == "curl" ]]; then
      resolved_url="$(curl --proto '=https' --tlsv1.2 -fsSLI -o /dev/null -w '%{url_effective}' \
        -H "User-Agent: ceruden-installer" "${WEB_LATEST_URL}" 2>/dev/null || true)"
    else
      resolved_url="$((wget --https-only --secure-protocol=TLSv1_2 --spider --max-redirect=0 \
        --header="User-Agent: ceruden-installer" "${WEB_LATEST_URL}" 2>&1 || true) \
        | sed -n 's/^[[:space:]]*[Ll]ocation:[[:space:]]*\([^[:space:]]*\).*/\1/p' \
        | tr -d '\r' | head -n 1 || true)"
    fi
    if [[ "${resolved_url}" == *"/releases/tag/"* ]]; then
      tag="${resolved_url##*/releases/tag/}"
      tag="${tag%%\?*}"
      tag="${tag%%#*}"
    fi
  fi

  [[ -n "${tag}" ]] || fail "Could not determine the latest Ceruden release from GitHub. Set CERUDEN_VERSION=v1.4.226 and retry."
  normalize_version "${tag}"
}

detect_platform() {
  local raw_os raw_arch
  raw_os="$(uname -s)"
  raw_arch="$(uname -m)"

  case "${raw_os}" in
    Darwin)
      OS="macos"
      case "${raw_arch}" in
        arm64|aarch64)
          ARCH="arm64"
          ;;
        x86_64|amd64)
          # Prefer native Apple Silicon build when running under Rosetta 2.
          if [[ "$(sysctl -n sysctl.proc_translated 2>/dev/null || printf '0')" == "1" ]]; then
            ARCH="arm64"
          else
            ARCH="x64"
          fi
          ;;
        *)
          fail "Unsupported macOS architecture: ${raw_arch}"
          ;;
      esac
      ;;
    Linux)
      OS="linux"
      case "${raw_arch}" in
        x86_64|amd64)
          ARCH="x64"
          ;;
        arm64|aarch64)
          fail "Linux ARM64 binaries are not published yet. Build from source: https://ceruden.com/docs/install#build-it-yourself"
          ;;
        *)
          fail "Unsupported Linux architecture: ${raw_arch}"
          ;;
      esac
      ;;
    *)
      fail "Unsupported operating system: ${raw_os}. For Windows, run: irm https://ceruden.com/install.ps1 | iex"
      ;;
  esac
}

select_asset() {
  local version="$1"
  local ver_num="${version#v}"

  if [[ "${OS}" == "macos" ]]; then
    if [[ "${ARCH}" == "arm64" ]]; then
      ASSET_NAME="ceruden-macos-arm64.dmg"
    else
      ASSET_NAME="ceruden-macos-x64.dmg"
    fi
    ASSET_KIND="dmg"
    return
  fi

  case "${LINUX_FORMAT}" in
    auto)
      if [[ "$(id -u)" -eq 0 ]] && command -v dpkg >/dev/null 2>&1; then
        ASSET_NAME="ceruden_${ver_num}_amd64.deb"
        ASSET_KIND="deb"
      else
        ASSET_NAME="ceruden-linux.AppImage"
        ASSET_KIND="appimage"
      fi
      ;;
    deb)
      command -v dpkg >/dev/null 2>&1 || fail "CERUDEN_LINUX_FORMAT=deb requested, but dpkg is not available on this system."
      ASSET_NAME="ceruden_${ver_num}_amd64.deb"
      ASSET_KIND="deb"
      ;;
    appimage)
      ASSET_NAME="ceruden-linux.AppImage"
      ASSET_KIND="appimage"
      ;;
    *)
      fail "Invalid CERUDEN_LINUX_FORMAT '${LINUX_FORMAT}'. Use auto, appimage, or deb."
      ;;
  esac
}

sha256_file() {
  local target="$1"
  if command -v shasum >/dev/null 2>&1; then
    shasum -a 256 "${target}" | awk '{print $1}'
  elif command -v sha256sum >/dev/null 2>&1; then
    sha256sum "${target}" | awk '{print $1}'
  elif command -v openssl >/dev/null 2>&1; then
    openssl dgst -sha256 "${target}" | awk '{print $NF}'
  else
    printf ''
  fi
}

verify_checksum() {
  local sums_file="$1"
  local asset_path="$2"
  local asset_name="$3"

  local expected=""
  expected="$(awk -v name="${asset_name}" '$2 == name || $2 == ("*" name) { print $1; exit }' "${sums_file}" | tr '[:upper:]' '[:lower:]')"
  if [[ -z "${expected}" || ! "${expected}" =~ ^[0-9a-f]{64}$ ]]; then
    if [[ "${ALLOW_UNVERIFIED}" == "1" ]]; then
      warn "No valid SHA-256 entry found for ${asset_name} in SHA256SUMS.txt; continuing without checksum verification (CERUDEN_ALLOW_UNVERIFIED=1)."
      return 0
    fi
    fail "No valid SHA-256 entry found for ${asset_name} in SHA256SUMS.txt. Aborting installation (set CERUDEN_ALLOW_UNVERIFIED=1 to bypass)."
  fi

  local actual=""
  actual="$(sha256_file "${asset_path}" | tr '[:upper:]' '[:lower:]')"
  if [[ -z "${actual}" ]]; then
    if [[ "${ALLOW_UNVERIFIED}" == "1" ]]; then
      warn "No SHA-256 tool (shasum, sha256sum, or openssl) is installed; continuing without checksum verification (CERUDEN_ALLOW_UNVERIFIED=1)."
      return 0
    fi
    fail "No SHA-256 tool (shasum, sha256sum, or openssl) is installed; cannot verify checksum. Install one or set CERUDEN_ALLOW_UNVERIFIED=1 to bypass."
  fi

  if [[ "${actual}" != "${expected}" ]]; then
    fail "SHA-256 mismatch for ${asset_name}! Expected ${expected}, got ${actual}."
  fi
  info "Verified SHA-256 checksum for ${asset_name}."
}

install_macos_dmg() {
  local dmg_path="$1"
  local target_dir="${APP_DIR}"

  if [[ -z "${target_dir}" ]]; then
    if [[ -w "/Applications" ]]; then
      target_dir="/Applications"
    else
      target_dir="${HOME}/Applications"
    fi
  fi
  mkdir -p "${target_dir}"

  MOUNT_DIR="${TMP_DIR}/mnt"
  mkdir -p "${MOUNT_DIR}"

  info "Mounting ${ASSET_NAME}..."
  hdiutil attach "${dmg_path}" -nobrowse -quiet -mountpoint "${MOUNT_DIR}"

  local app_src=""
  if [[ -d "${MOUNT_DIR}/Ceruden.app" ]]; then
    app_src="${MOUNT_DIR}/Ceruden.app"
  else
    app_src="$(find "${MOUNT_DIR}" -maxdepth 2 -name '*.app' -print -quit)"
  fi
  [[ -n "${app_src}" && -d "${app_src}" ]] || fail "Could not locate Ceruden.app inside ${ASSET_NAME}."

  local app_dest="${target_dir}/Ceruden.app"
  info "Installing Ceruden.app to ${app_dest}..."
  rm -rf "${app_dest}"
  ditto "${app_src}" "${app_dest}"

  hdiutil detach "${MOUNT_DIR}" -quiet >/dev/null 2>&1 || true
  MOUNT_DIR=""

  log ""
  info "Ceruden ${VERSION} installed at ${app_dest}"
  log "Start free — no account or API key needed to try."

  # Only print the macOS unsigned-preview Gatekeeper hint when the bundle is not notarized.
  if command -v spctl >/dev/null 2>&1; then
    if ! spctl --assess --type execute "${app_dest}" >/dev/null 2>&1; then
      log ""
      log "First launch note (unsigned preview build):"
      log "  If macOS says it cannot verify Ceruden, open:"
      log "  System Settings -> Privacy & Security -> Open Anyway"
    fi
  fi
}

install_linux_deb() {
  local deb_path="$1"
  info "Installing ${ASSET_NAME}..."
  # Allow the unprivileged _apt user to traverse the temp directory and read the .deb without warnings.
  chmod 755 "${TMP_DIR}"
  chmod 644 "${deb_path}"
  if [[ "$(id -u)" -eq 0 ]]; then
    if command -v apt-get >/dev/null 2>&1; then
      apt-get install -y "${deb_path}"
    else
      dpkg -i "${deb_path}"
    fi
  elif command -v sudo >/dev/null 2>&1 && sudo -n true >/dev/null 2>&1; then
    if command -v apt-get >/dev/null 2>&1; then
      sudo apt-get install -y "${deb_path}"
    else
      sudo dpkg -i "${deb_path}"
    fi
  else
    local saved_deb="${PWD}/${ASSET_NAME}"
    cp "${deb_path}" "${saved_deb}"
    log ""
    info "Downloaded ${saved_deb}"
    log "Run with sudo to finish installing the .deb package:"
    log "  sudo apt install -y \"${saved_deb}\""
    return 0
  fi

  log ""
  info "Ceruden ${VERSION} installed via .deb package."
  log "Start free — no account or API key needed to try."
}

install_linux_appimage() {
  local appimage_path="$1"
  mkdir -p "${INSTALL_DIR}"
  local dest="${INSTALL_DIR}/ceruden"
  install -m 0755 "${appimage_path}" "${dest}"

  log ""
  info "Ceruden ${VERSION} installed to ${dest}"
  log "Start free — no account or API key needed to try."
  log "Tip: prefer a system .deb package? Re-run with CERUDEN_LINUX_FORMAT=deb."

  case ":${PATH}:" in
    *":${INSTALL_DIR}:"*) ;;
    *)
      log ""
      log "Add ${INSTALL_DIR} to your PATH to launch with 'ceruden':"
      log "  export PATH=\"${INSTALL_DIR}:\$PATH\""
      ;;
  esac
}

main() {
  parse_args "$@"
  require_https_client
  detect_platform

  if [[ -n "${REQUESTED_VERSION}" ]]; then
    VERSION="$(normalize_version "${REQUESTED_VERSION}")"
  else
    VERSION="$(resolve_latest_version)"
  fi

  select_asset "${VERSION}"

  ASSET_URL="${RELEASES_BASE_URL}/${VERSION}/${ASSET_NAME}"
  SUMS_URL="${RELEASES_BASE_URL}/${VERSION}/SHA256SUMS.txt"

  if [[ "${DRY_RUN}" == "1" ]]; then
    log "Ceruden install dry-run:"
    log "  OS:       ${OS}"
    log "  Arch:     ${ARCH}"
    log "  Version:  ${VERSION}"
    log "  Format:   ${ASSET_KIND}"
    log "  Asset:    ${ASSET_NAME}"
    log "  URL:      ${ASSET_URL}"
    log "  Sums URL: ${SUMS_URL}"
    exit 0
  fi

  TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/ceruden-install.XXXXXX")"
  local asset_path="${TMP_DIR}/${ASSET_NAME}"
  local sums_path="${TMP_DIR}/SHA256SUMS.txt"

  info "Downloading Ceruden ${VERSION} (${ASSET_NAME})..."
  https_download "${ASSET_URL}" "${asset_path}"

  if https_download "${SUMS_URL}" "${sums_path}" 2>/dev/null; then
    verify_checksum "${sums_path}" "${asset_path}" "${ASSET_NAME}"
  elif [[ "${ALLOW_UNVERIFIED}" == "1" ]]; then
    warn "Could not download SHA256SUMS.txt for ${VERSION}; continuing without checksum verification (CERUDEN_ALLOW_UNVERIFIED=1)."
  else
    fail "Could not download SHA256SUMS.txt for ${VERSION}. Aborting installation (set CERUDEN_ALLOW_UNVERIFIED=1 to bypass)."
  fi

  case "${ASSET_KIND}" in
    dmg)
      install_macos_dmg "${asset_path}"
      ;;
    deb)
      install_linux_deb "${asset_path}"
      ;;
    appimage)
      install_linux_appimage "${asset_path}"
      ;;
  esac
}

main "$@"
