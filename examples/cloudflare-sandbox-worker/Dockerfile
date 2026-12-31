FROM docker.io/cloudflare/sandbox:0.12.14

ARG CERUDEN_SERVER_URL=""

RUN apt-get update \
  && apt-get install -y --no-install-recommends git curl ca-certificates gnupg \
  && mkdir -p -m 755 /etc/apt/keyrings \
  && curl -fsSL https://cli.github.com/packages/githubcli-archive-keyring.gpg -o /etc/apt/keyrings/githubcli-archive-keyring.gpg \
  && chmod go+r /etc/apt/keyrings/githubcli-archive-keyring.gpg \
  && echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/githubcli-archive-keyring.gpg] https://cli.github.com/packages stable main" > /etc/apt/sources.list.d/github-cli.list \
  && apt-get update \
  && apt-get install -y --no-install-recommends gh \
  && rm -rf /var/lib/apt/lists/*

RUN set -eu; \
  ARCH="$(uname -m)"; \
  case "$ARCH" in \
    x86_64|amd64) CERUDEN_ARCH="x64" ;; \
    aarch64|arm64) CERUDEN_ARCH="arm64" ;; \
    *) echo "Unsupported arch: $ARCH" >&2; exit 1 ;; \
  esac; \
  URL="${CERUDEN_SERVER_URL:-https://github.com/eoinforker/ceruden/releases/latest/download/ceruden-server-linux-${CERUDEN_ARCH}.tar.gz}"; \
  mkdir -p /opt/ceruden; \
  if curl -fsSL "$URL" -o /tmp/ceruden-server.tar.gz; then \
    tar -xzf /tmp/ceruden-server.tar.gz -C /opt/ceruden --strip-components=1; \
    rm -f /tmp/ceruden-server.tar.gz; \
    ln -sf /opt/ceruden/bin/ceruden-ide /usr/local/bin/ceruden-ide; \
    ln -sf /opt/ceruden/bin/ceruden-ide /usr/local/bin/ceru; \
    ln -sf /opt/ceruden/bin/ceruden-ide /usr/local/bin/cerudend; \
  else \
    echo "WARNING: Could not download $URL — publish a Ceruden GitHub Release with ceruden-server-linux-${CERUDEN_ARCH}.tar.gz or pass CERUDEN_SERVER_URL." >&2; \
  fi

WORKDIR /workspace
