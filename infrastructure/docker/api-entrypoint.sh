#!/bin/sh
# Generates strong per-installation secrets on first start (stored in the `secrets` volume)
# for any secret not supplied through the environment. Nothing is hardcoded in the image.
set -eu
FILE=/app/secrets/runtime.env
gen() { node -e "process.stdout.write(require('crypto').randomBytes(32).toString('hex'))"; }
if [ ! -s "$FILE" ]; then
  umask 077
  printf 'GEN_JWT_ACCESS_SECRET=%s\nGEN_JWT_REFRESH_SECRET=%s\nGEN_SANDBOX_GATEWAY_SECRET=%s\n' "$(gen)" "$(gen)" "$(gen)" > "$FILE"
fi
. "$FILE"
weak() { v="$1"; case "$v" in ""|change-me*) return 0 ;; esac; [ "${#v}" -lt 32 ]; }
weak "${JWT_ACCESS_SECRET:-}" && export JWT_ACCESS_SECRET="$GEN_JWT_ACCESS_SECRET"
weak "${JWT_REFRESH_SECRET:-}" && export JWT_REFRESH_SECRET="$GEN_JWT_REFRESH_SECRET"
weak "${SANDBOX_GATEWAY_SECRET:-}" && export SANDBOX_GATEWAY_SECRET="$GEN_SANDBOX_GATEWAY_SECRET"
exec "$@"
