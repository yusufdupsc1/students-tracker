#!/bin/sh
# MCP setup for students-tracker — run from the project root:
#   ./scripts/mcp-setup.sh           prompt for tokens, install/check servers, verify
#   ./scripts/mcp-setup.sh --check   only verify current configuration
#   ./scripts/mcp-setup.sh --rotate-github  force-prompt for a fresh GitHub PAT
#
# Tokens are read silently (no echo), stored in ~/.students-tracker-mcp.env
# (chmod 600, outside the repo) and copied into the gitignored
# .claude/settings.local.json `env` block so Claude Code picks them up.
# Nothing secret is ever committed or printed.
set -eu

MODE="${1:-setup}"
cd "$(dirname "$0")/.."
ENV_FILE="$HOME/.students-tracker-mcp.env"
LOCAL_SETTINGS=".claude/settings.local.json"

load_env_file() {
  [ -f "$ENV_FILE" ] || return 0
  set -a
  # shellcheck disable=SC1090
  . "$ENV_FILE"
  set +a
}

prompt_secret() {
  # $1 = env var name, $2 = prompt label
  eval "_cur=\${$1:-}"
  if [ -n "$_cur" ]; then return 0; fi
  if [ ! -t 0 ]; then
    echo "ERROR: $1 is not set and stdin is not a TTY. Export it or run interactively." >&2
    exit 1
  fi
  printf "%s: " "$2"
  stty -echo 2>/dev/null || true
  read -r _val || _val=""
  stty echo 2>/dev/null || true
  printf "\n"
  eval "$1=\$_val"
}

validate() {
  case "${GITHUB_PERSONAL_ACCESS_TOKEN:-}" in
    ghp_*|github_pat_*) ;;
    *) echo "WARN: GITHUB_PERSONAL_ACCESS_TOKEN does not look like ghp_.../github_pat_..." >&2 ;;
  esac
  case "${SUPABASE_ACCESS_TOKEN:-}" in
    sb_pat_*) ;;
    *) echo "WARN: SUPABASE_ACCESS_TOKEN does not look like sb_pat_..." >&2 ;;
  esac
  case "${SUPABASE_PROJECT_REF:-}" in
    ''|*[!a-z0-9]*) echo "WARN: SUPABASE_PROJECT_REF should be the lowercase project ref from the dashboard URL" >&2 ;;
  esac
}

write_env_file() {
  umask 077
  {
    printf "GITHUB_PERSONAL_ACCESS_TOKEN=%s\n" "$GITHUB_PERSONAL_ACCESS_TOKEN"
    printf "SUPABASE_ACCESS_TOKEN=%s\n" "$SUPABASE_ACCESS_TOKEN"
    printf "SUPABASE_PROJECT_REF=%s\n" "$SUPABASE_PROJECT_REF"
  } > "$ENV_FILE"
  chmod 600 "$ENV_FILE"
}

write_local_settings() {
  mkdir -p .claude
  GITHUB_PERSONAL_ACCESS_TOKEN="$GITHUB_PERSONAL_ACCESS_TOKEN" \
  SUPABASE_ACCESS_TOKEN="$SUPABASE_ACCESS_TOKEN" \
  SUPABASE_PROJECT_REF="$SUPABASE_PROJECT_REF" \
  python3 - "$LOCAL_SETTINGS" <<'PY'
import json, os, sys
path = sys.argv[1]
data = {}
if os.path.exists(path):
    with open(path) as f:
        data = json.load(f)
data.setdefault("env", {}).update({
    "GITHUB_PERSONAL_ACCESS_TOKEN": os.environ["GITHUB_PERSONAL_ACCESS_TOKEN"],
    "SUPABASE_ACCESS_TOKEN": os.environ["SUPABASE_ACCESS_TOKEN"],
    "SUPABASE_PROJECT_REF": os.environ["SUPABASE_PROJECT_REF"],
})
with open(path, "w") as f:
    json.dump(data, f, indent=2)
    f.write("\n")
PY
  echo "Wrote $LOCAL_SETTINGS (gitignored). Existing settings preserved."
}

ensure_github_binary() {
  if command -v github-mcp-server >/dev/null 2>&1; then
    echo "github-mcp-server: found ($(command -v github-mcp-server))"
    return 0
  fi
  case "$(uname -s)" in
    Linux*)
      url="https://github.com/github/github-mcp-server/releases/latest/download/github-mcp-server_linux_arm64.tar.gz"
      dest="${PREFIX:-$HOME/.local}/bin"
      mkdir -p "$dest" "${TMPDIR:-/tmp}/ghmcp"
      echo "github-mcp-server not found — downloading linux/arm64 build to $dest ..."
      curl -fsSL "$url" -o "${TMPDIR:-/tmp}/ghmcp/mcp.tar.gz"
      tar -xzf "${TMPDIR:-/tmp}/ghmcp/mcp.tar.gz" -C "${TMPDIR:-/tmp}/ghmcp"
      cp "${TMPDIR:-/tmp}/ghmcp/github-mcp-server" "$dest/github-mcp-server"
      chmod +x "$dest/github-mcp-server"
      echo "Installed. Make sure $dest is on your PATH."
      ;;
    *)
      echo "WARN: github-mcp-server binary not on PATH. Install it (Docker image or release binary) — see AGENTS.md." >&2
      ;;
  esac
}

verify() {
  load_env_file
  missing=""
  [ -n "${GITHUB_PERSONAL_ACCESS_TOKEN:-}" ] || missing="$missing GITHUB_PERSONAL_ACCESS_TOKEN"
  [ -n "${SUPABASE_ACCESS_TOKEN:-}" ] || missing="$missing SUPABASE_ACCESS_TOKEN"
  [ -n "${SUPABASE_PROJECT_REF:-}" ] || missing="$missing SUPABASE_PROJECT_REF"
  if [ -n "$missing" ]; then
    echo "MISSING:$missing" >&2
    echo "Run ./scripts/mcp-setup.sh to configure." >&2
    exit 1
  fi
  echo "Env file: $ENV_FILE (present, values not shown)"
  [ -f "$LOCAL_SETTINGS" ] && echo "Local settings: $LOCAL_SETTINGS (present)" || echo "WARN: $LOCAL_SETTINGS missing — run setup mode." >&2
  command -v github-mcp-server >/dev/null 2>&1 && echo "github-mcp-server: OK" || echo "github-mcp-server: NOT FOUND" >&2
  if [ "${SKIP_CLAUDE_CHECK:-0}" != "1" ] && command -v claude >/dev/null 2>&1; then
    echo "--- claude mcp list ---"
    timeout 90 claude mcp list 2>&1 | grep -E "github:|supabase:|playwright:" || true
  fi
  echo "Note: restart Claude Code from the project root after setup so project MCP servers load."
}

load_env_file
if [ "$MODE" = "--check" ]; then
  verify
  exit 0
fi
if [ "$MODE" = "--rotate-github" ]; then
  unset GITHUB_PERSONAL_ACCESS_TOKEN
fi

# GitHub PAT scope: THIS repo only — Contents (push) + Pull requests write,
# so agents can push branches and open PRs. Supabase stays read-only
# (--read-only in .mcp.json) by CEO rule; DB changes ship as reviewed
# migration files, never direct MCP writes. See CLAUDE.md operating rules.
prompt_secret GITHUB_PERSONAL_ACCESS_TOKEN "GitHub fine-grained PAT (this repo: Contents+PRs write)"
prompt_secret SUPABASE_ACCESS_TOKEN "Supabase PAT (sb_pat_...)"
prompt_secret SUPABASE_PROJECT_REF "Supabase project ref"
validate
write_env_file
write_local_settings
ensure_github_binary
verify
