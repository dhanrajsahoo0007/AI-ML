#!/bin/sh
# Release guard (governance card T-023): refuses a shell command that would
#   (a) push or merge to `main` while `npm run check:governance -- --mode release` fails,
#   (b) run wrangler against the production or staging environment (--env production|staging),
#   (c) run database migrations against a database that is not on this machine,
#   (d) change the repository's visibility.
# Production deploys, remote migrations and visibility changes are owner tasks (AGENTS.md); agents prepare them.
#
# Usage:
#   scripts/guard-release.sh '<command>'
#   printf '%s' '<command>' | scripts/guard-release.sh
# A JSON object on stdin with a "command" field (an agent's pre-command hook payload) works too.
#
# Exit codes: 0 allowed, 2 refused (the reason is on stderr), 1 usage error.
#
# Environment (for tests and special setups):
#   GUARD_GOVERNANCE_CMD   the gate to run for (a); default: npm run --silent check:governance -- --mode release
#   GUARD_CURRENT_BRANCH   the current branch; default: git rev-parse --abbrev-ref HEAD
#   GUARD_CURRENT_UPSTREAM the current branch's upstream (e.g. origin/main); default: git rev-parse @{u}, "none"
#   GUARD_PR_BASE          the base branch of a `gh pr merge`; default: asked from gh, "unknown" if that fails
#   DATABASE_URL, DATABASE_URL_DIRECT   checked for (c) when the command sets no URL itself

set -u

if [ "$#" -gt 0 ]; then
  cmd="$*"
else
  cmd="$(cat)"
fi

# A hook payload: {"tool_input": {"command": "..."}} or {"command": "..."}.
case "$cmd" in
  "{"*)
    extracted="$(printf '%s' "$cmd" | node -e '
      let s = "";
      process.stdin.on("data", (d) => (s += d)).on("end", () => {
        try {
          const j = JSON.parse(s);
          process.stdout.write(String((j.tool_input && j.tool_input.command) || j.command || ""));
        } catch {
          process.exit(1);
        }
      });' 2>/dev/null)" && cmd="$extracted"
    ;;
esac

if [ -z "$(printf '%s' "$cmd" | tr -d '[:space:]')" ]; then
  echo "guard-release: no command given (pass it as an argument or on stdin)" >&2
  exit 1
fi

# One line, so every pattern sees the whole command (compound commands included).
flat="$(printf '%s' "$cmd" | tr '\n' ' ')"

refuse() {
  echo "guard-release: refused: $1" >&2
  # Credentials in URLs are masked, so the message can go into a log.
  echo "guard-release: command: $(printf '%s' "$flat" | sed -E 's#://[^@/[:space:]]*@#://***@#g')" >&2
  exit 2
}

has() {
  printf '%s' "$flat" | grep -Eq -- "$1"
}

repo_root="$(cd "$(dirname "$0")/.." && pwd)"
current_branch="${GUARD_CURRENT_BRANCH:-$(git -C "$repo_root" rev-parse --abbrev-ref HEAD 2>/dev/null || echo unknown)}"
current_upstream="${GUARD_CURRENT_UPSTREAM:-$(git -C "$repo_root" rev-parse --abbrev-ref --symbolic-full-name '@{u}' 2>/dev/null || echo none)}"

# ── (b) wrangler against production or staging ──
if has '(^|[^[:alnum:]_-])wrangler([[:space:]]|$)' &&
  has '(--env|-e)([[:space:]]+|=)["'"'"']?(production|staging)\b'; then
  refuse "wrangler with --env production or --env staging is an owner task (deploys, secrets and rollbacks go through the owner or .github/workflows/deploy.yml)."
fi

# ── (d) repository visibility ──
if has '\bgh[[:space:]]+repo[[:space:]]+edit\b.*--visibility' ||
  has '\bgh[[:space:]]+api\b.*repos/.*(\bprivate=|\bvisibility=)' ||
  has '\bgh[[:space:]]+api\b.*(\bprivate=|\bvisibility=).*repos/'; then
  refuse "changing the repository's visibility is an owner task (governance owner step O-1)."
fi

# ── (c) migrations against a database that is not local ──
is_local_url() {
  # postgres://user:pass@HOST:port/db → HOST; local = localhost, 127.x, ::1, a unix socket, or no host at all.
  host="$(printf '%s' "$1" | sed -E 's#^[a-zA-Z0-9+]+://##; s#^[^@/]*@##; s#^\[([^]]*)\].*#\1#; s#[:/?].*$##')"
  case "$host" in
    "" | localhost | 127.* | ::1 | host.docker.internal) return 0 ;;
    *) return 1 ;;
  esac
}
if has '(db:migrate|drizzle-kit[[:space:]]+(migrate|push))'; then
  urls="$(printf '%s' "$flat" | grep -Eo 'DATABASE_URL(_DIRECT)?=("[^"]*"|'"'"'[^'"'"']*'"'"'|[^[:space:]]+)' |
    sed -E 's/^DATABASE_URL(_DIRECT)?=//; s/^["'"'"']//; s/["'"'"']$//')"
  if [ -z "$urls" ]; then
    urls="$(printf '%s\n%s' "${DATABASE_URL:-}" "${DATABASE_URL_DIRECT:-}")"
  fi
  for url in $urls; do
    if ! is_local_url "$url"; then
      refuse "migrations against a non-local database ($(printf '%s' "$url" | sed -E 's#://[^@/]*@#://***@#; s#\?.*$##')) run only from CI or by the owner (AGENTS.md golden rule 11)."
    fi
  done
fi

# ── (a) push or merge to main ──
# A `git push` with no refspec (at most the remote): it pushes the current branch to its upstream.
bare_push() {
  printf '%s\n' "$flat" | tr ';&|' '\n\n\n' | awk '
    {
      n = split($0, w, /[ \t]+/); git = 0; push = 0; args = 0
      for (i = 1; i <= n; i++) {
        if (w[i] == "") continue
        if (!git) { if (w[i] == "git") git = 1; continue }
        if (!push) { if (w[i] == "push") push = 1; continue }
        if (w[i] ~ /^-/) continue
        args++
      }
      if (push && args <= 1) found = 1
    }
    END { exit found ? 0 : 1 }'
}
targets_main=false
if has '\bgit[[:space:]]+([^;&|]*[[:space:]])?push\b'; then
  # An explicit main refspec (main, +main, HEAD:main, HEAD:+main, x:refs/heads/main), or a bare push from the main
  # branch or from a branch whose upstream is main.
  if has '\bpush\b[^;&|]*([[:space:]]|:|refs/heads/)\+?main([[:space:];&|]|$)'; then
    targets_main=true
  elif ! has '\bpush\b[^;&|]*[[:space:]](--tags|--delete|-d)\b'; then
    if [ "$current_branch" = "main" ]; then
      targets_main=true
    else
      case "$current_upstream" in
        main | */main) bare_push && targets_main=true ;;
      esac
    fi
  fi
fi
if has '\bgit[[:space:]]+([^;&|]*[[:space:]])?merge\b' && ! has '\bmerge[[:space:]]+--abort\b'; then
  if [ "$current_branch" = "main" ] || has '\b(checkout|switch)[[:space:]]+main([[:space:];&|]|$)'; then
    targets_main=true
  fi
fi
if has '\bgh[[:space:]]+pr[[:space:]]+merge\b'; then
  base="${GUARD_PR_BASE:-}"
  if [ -z "$base" ]; then
    pr="$(printf '%s' "$flat" | sed -nE 's/.*gh[[:space:]]+pr[[:space:]]+merge[[:space:]]+([0-9]+|https:[^[:space:]]+).*/\1/p')"
    base="$(gh pr view ${pr:+"$pr"} --json baseRefName --jq .baseRefName 2>/dev/null || echo unknown)"
  fi
  if [ "$base" = "main" ] || [ "$base" = "unknown" ]; then
    targets_main=true
  fi
fi

if [ "$targets_main" = true ]; then
  gate="${GUARD_GOVERNANCE_CMD:-npm run --silent check:governance -- --mode release}"
  echo "guard-release: this pushes or merges to main; running the governance gate: $gate" >&2
  if ! (cd "$repo_root" && sh -c "$gate") >&2; then
    refuse "the governance gate fails in release mode. Fix its errors (npm run check:governance -- --mode release), then try again; follow governance/CHECKLIST.md before anything reaches main."
  fi
fi

exit 0
