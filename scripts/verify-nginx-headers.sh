#!/usr/bin/env bash
set -euo pipefail

BASE_URL="${1:-http://127.0.0.1:8080}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DIST_ASSETS_DIR="$SCRIPT_DIR/../dist/assets"

# Discover one real hashed asset from dist/assets or container mount
ASSET_PATH="${ASSET_PATH:-}"
if [ -z "$ASSET_PATH" ] && [ -d "$DIST_ASSETS_DIR" ]; then
  FIRST_ASSET="$(ls "$DIST_ASSETS_DIR"/*.js 2>/dev/null | head -n1 || true)"
  if [ -n "$FIRST_ASSET" ]; then
    ASSET_PATH="/assets/$(basename "$FIRST_ASSET")"
  fi
fi
ASSET_PATH="${ASSET_PATH:-/assets/index.js}"

REQUIRED_SEC_HEADERS=(
  "x-frame-options: DENY"
  "x-content-type-options: nosniff"
  "x-xss-protection: 1; mode=block"
  "referrer-policy: strict-origin-when-cross-origin"
  "strict-transport-security: max-age=63072000; includeSubDomains; preload"
  "permissions-policy: camera=(self)"
  "content-security-policy: default-src 'self'"
)

check_path() {
  local path="$1"
  local expected_cache="$2"
  local expect_robots="$3"
  local disallow_immutable="$4"

  echo "=== curl -I ${BASE_URL}${path} ==="
  local headers
  headers="$(curl -sSI "${BASE_URL}${path}" | tr -d '\r')"
  echo "$headers"

  local lower
  lower="$(printf '%s' "$headers" | tr '[:upper:]' '[:lower:]')"

  for h in "${REQUIRED_SEC_HEADERS[@]}"; do
    local h_lower
    h_lower="$(printf '%s' "$h" | tr '[:upper:]' '[:lower:]')"
    if ! printf '%s\n' "$lower" | grep -qF "$h_lower"; then
      echo "FAIL [$path]: missing security header '$h'" >&2
      return 1
    fi
  done

  if ! printf '%s\n' "$lower" | grep -qE "^cache-control:.*${expected_cache}"; then
    echo "FAIL [$path]: expected Cache-Control matching '${expected_cache}'" >&2
    return 1
  fi

  if [ "$disallow_immutable" = "yes" ] && printf '%s\n' "$lower" | grep -qE "^cache-control:.*immutable"; then
    echo "FAIL [$path]: Cache-Control must NOT contain immutable" >&2
    return 1
  fi

  if printf '%s\n' "$lower" | grep -q "stale-while-revalidate"; then
    echo "FAIL [$path]: must NOT include stale-while-revalidate" >&2
    return 1
  fi

  if [ "$expect_robots" = "yes" ]; then
    if ! printf '%s\n' "$lower" | grep -qF "x-robots-tag: noindex, nofollow, noarchive"; then
      echo "FAIL [$path]: expected X-Robots-Tag: noindex, nofollow, noarchive" >&2
      return 1
    fi
  fi
}

check_path "/" "no-cache" "no" "yes"
check_path "/index.html" "no-cache" "no" "yes"
check_path "/app" "no-cache" "yes" "yes"
check_path "/app/x" "no-cache" "yes" "yes"
check_path "$ASSET_PATH" "immutable" "no" "no"
check_path "/sw.js" "no-cache" "no" "yes"
check_path "/registerSW.js" "no-cache" "no" "yes"
check_path "/manifest.webmanifest" "no-cache" "no" "yes"

echo "✅ All NGINX security, cache, and robots headers verified cleanly."
