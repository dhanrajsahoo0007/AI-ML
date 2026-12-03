#!/usr/bin/env bash
# Restore drill (governance card T-051): downloads the newest nightly backup from R2, decrypts it with the owner's
# offline age key, restores it into an EMPTY scratch database and checks row counts. Owner-run, quarterly
# (governance/calendar.yaml `restore-drill`); log each drill in governance/incident-log.md.
#
# Usage:
#   scripts/restore-drill.sh --key <age identity file> --target <scratch postgres URL> [options]
#
# Options:
#   --key FILE           the age identity (private key) file matching BACKUP_AGE_PUBLIC_KEY. Never commit it.
#   --target URL         the scratch database. It must be EMPTY (no tables in public or drizzle): the drill never
#                        overwrites anything. Local hosts are accepted as they are; any other host also needs
#                        --confirm-host with the same host name.
#   --confirm-host HOST  repeat the target's host name when it is not local (a scratch Neon branch, say).
#   --object KEY         restore this object (e.g. daily/2026-12-01.dump.age) instead of the newest daily one.
#   --file PATH          restore this local encrypted dump instead of downloading one (no R2 access needed).
#   --min-rows T=N       fail unless table T (public schema) has at least N rows; repeatable. Example: user=1
#   --max-age-days N     fail when the newest daily backup is older than N days (default 2).
#   -h, --help           this text.
#
# Environment (when downloading): BACKUP_R2_ENDPOINT (https://<account id>.r2.cloudflarestorage.com),
# BACKUP_R2_BUCKET, BACKUP_R2_ACCESS_KEY_ID, BACKUP_R2_SECRET_ACCESS_KEY: a read-only R2 token is enough.
#
# Needs: age, pg_restore and psql 17 or newer (macOS: `brew install age libpq`), and the AWS CLI v2 when
# downloading. A local scratch database: `docker run --rm -d -p 55432:5432 -e POSTGRES_PASSWORD=drill postgres:17`,
# then --target postgres://postgres:drill@127.0.0.1:55432/postgres.
#
# Exit codes: 0 drill passed, 1 drill failed, 2 refused (bad arguments or an unsafe target).

set -euo pipefail

usage() { sed -n '2,/^$/p' "$0" | sed 's/^# \{0,1\}//'; }
die() { echo "restore-drill: $1" >&2; exit "${2:-1}"; }
refuse() { die "refused: $1" 2; }

key=""
target=""
confirm_host=""
object=""
file=""
max_age_days=2
min_rows=()

while [ "$#" -gt 0 ]; do
  case "$1" in
    -h | --help) usage; exit 0 ;;
    --key) key="${2:-}"; shift 2 ;;
    --target) target="${2:-}"; shift 2 ;;
    --confirm-host) confirm_host="${2:-}"; shift 2 ;;
    --object) object="${2:-}"; shift 2 ;;
    --file) file="${2:-}"; shift 2 ;;
    --min-rows) min_rows+=("${2:-}"); shift 2 ;;
    --max-age-days) max_age_days="${2:-}"; shift 2 ;;
    *) refuse "unknown argument $1 (see --help)" ;;
  esac
done

[ -n "$key" ] || refuse "--key <age identity file> is required"
[ -f "$key" ] || refuse "the key file $key does not exist"
[ -n "$target" ] || refuse "--target <scratch postgres URL> is required"
case "$max_age_days" in '' | *[!0-9]*) refuse "--max-age-days takes a whole number" ;; esac
for rule in ${min_rows[@]+"${min_rows[@]}"}; do
  printf '%s' "$rule" | grep -Eq '^[a-z_][a-z0-9_]*=[0-9]+$' || refuse "--min-rows takes table=N, got '$rule'"
done
if [ -n "$object" ]; then
  printf '%s' "$object" | grep -Eq '^(daily/[0-9]{4}-[0-9]{2}-[0-9]{2}|monthly/[0-9]{4}-[0-9]{2})\.dump\.age$' ||
    refuse "--object must look like daily/YYYY-MM-DD.dump.age or monthly/YYYY-MM.dump.age"
fi

# ── The target must be a scratch database ──
# postgres://user:pass@HOST:port/db → HOST (same parsing as scripts/guard-release.sh).
host="$(printf '%s' "$target" | sed -E 's#^[a-zA-Z0-9+]+://##; s#^[^@/]*@##; s#^\[([^]]*)\].*#\1#; s#[:/?].*$##')"
case "$target" in postgres://* | postgresql://*) ;; *) refuse "--target must be a postgres:// URL" ;; esac
case "$host" in
  localhost | 127.* | ::1 | host.docker.internal) ;;
  "") refuse "--target has no host" ;;
  *)
    [ "$confirm_host" = "$host" ] ||
      refuse "$host is not a local host; if it really is a scratch database, add --confirm-host $host"
    ;;
esac
for name in DATABASE_URL DATABASE_URL_DIRECT; do
  value="${!name:-}"
  [ -n "$value" ] && [ "$value" = "$target" ] && refuse "--target is the same URL as \$$name"
done

# ── Tools ──
need() { command -v "$1" > /dev/null 2>&1 || die "$1 is not installed (see --help)"; }
need age
need pg_restore
need psql
major="$(pg_restore --version | grep -Eo '[0-9]+' | head -n1)"
[ "$major" -ge 17 ] || die "pg_restore $major is too old: the dumps are made by pg_dump 17"

masked="$(printf '%s' "$target" | sed -E 's#://[^@/]*@#://***@#')"
psql_q() { psql -X -q -A -t -v ON_ERROR_STOP=1 --dbname="$target" -c "$1"; }

existing="$(psql_q "select count(*) from pg_tables where schemaname in ('public', 'drizzle')")" ||
  die "cannot connect to $masked"
[ "$existing" = "0" ] || refuse "$masked already has $existing table(s); the drill restores only into an empty database"

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

# ── Fetch ──
if [ -n "$file" ]; then
  [ -f "$file" ] || die "$file does not exist"
  cp "$file" "$work/backup.dump.age"
  echo "Backup: local file $file"
else
  need aws
  for name in BACKUP_R2_ENDPOINT BACKUP_R2_BUCKET BACKUP_R2_ACCESS_KEY_ID BACKUP_R2_SECRET_ACCESS_KEY; do
    [ -n "${!name:-}" ] || die "$name is not set (see --help)"
  done
  export AWS_ACCESS_KEY_ID="$BACKUP_R2_ACCESS_KEY_ID" AWS_SECRET_ACCESS_KEY="$BACKUP_R2_SECRET_ACCESS_KEY"
  export AWS_DEFAULT_REGION=auto AWS_REQUEST_CHECKSUM_CALCULATION=when_required AWS_RESPONSE_CHECKSUM_VALIDATION=when_required
  s3() { aws --endpoint-url "$BACKUP_R2_ENDPOINT" "$@"; }
  newest="$(s3 s3api list-objects-v2 --bucket "$BACKUP_R2_BUCKET" --prefix daily/ --query 'Contents[].Key' --output text |
    tr '\t' '\n' | grep -E '^daily/[0-9]{4}-[0-9]{2}-[0-9]{2}\.dump\.age$' | sort | tail -n1 || true)"
  [ -n "$newest" ] || die "no daily backup in bucket $BACKUP_R2_BUCKET"
  newest_date="${newest#daily/}"
  newest_date="${newest_date%.dump.age}"
  age_days="$(node -e 'console.log(Math.floor((Date.now() - Date.parse(process.argv[1] + "T00:00:00Z")) / 864e5))' "$newest_date")"
  echo "Newest daily backup: $newest ($age_days day(s) old)"
  [ "$age_days" -le "$max_age_days" ] || die "the newest daily backup is $age_days days old (limit $max_age_days): check backup-nightly.yml"
  [ -n "$object" ] || object="$newest"
  s3 s3 cp --only-show-errors "s3://$BACKUP_R2_BUCKET/$object" "$work/backup.dump.age"
  echo "Backup: $object"
fi

# ── Decrypt and restore ──
age --decrypt --identity "$key" --output "$work/backup.dump" "$work/backup.dump.age" || die "decryption failed (wrong key?)"
pg_restore --list "$work/backup.dump" > "$work/toc.txt" || die "the dump is not a valid pg_dump custom-format archive"
echo "Archive: $(grep -c ' TABLE DATA ' "$work/toc.txt" || true) table(s) with data"
pg_restore --no-owner --no-privileges --exit-on-error --dbname="$target" "$work/backup.dump" ||
  die "pg_restore failed into $masked"

# ── Sanity checks ──
counts="$(psql_q "
  select table_schema || '.' || table_name || '=' ||
    (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', table_schema, table_name), false, true, '')))[1]::text
  from information_schema.tables
  where table_schema in ('public', 'drizzle') and table_type = 'BASE TABLE'
  order by 1")"
echo "Row counts:"
printf '%s\n' "$counts" | sed 's/^/  /'

fails=0
check() { echo "FAIL: $1" >&2; fails=$((fails + 1)); }
count_of() { printf '%s\n' "$counts" | grep -E "^$1=" | head -n1 | cut -d= -f2; }

for table in public.user public.session public.account public.consent_log public.newsletter_subscriber; do
  [ -n "$(count_of "$table")" ] || check "table $table is missing"
done
migrations="$(count_of drizzle.__drizzle_migrations)"
if [ -z "$migrations" ] || [ "$migrations" -lt 1 ]; then
  check "drizzle.__drizzle_migrations is missing or empty (the backup role needs SELECT on the drizzle schema: re-run roles.sql)"
fi
for rule in ${min_rows[@]+"${min_rows[@]}"}; do
  table="${rule%%=*}"
  want="${rule#*=}"
  got="$(count_of "public.$table")"
  if [ -z "$got" ]; then check "table public.$table is missing"; elif [ "$got" -lt "$want" ]; then check "public.$table has $got rows, expected at least $want"; fi
done

[ "$fails" = 0 ] || die "restore drill FAILED ($fails check(s)); the scratch database $masked is left as it is for inspection"
echo "Restore drill passed into $masked. Note it in governance/incident-log.md and set lastDone of restore-drill in governance/calendar.yaml; then drop the scratch database."
