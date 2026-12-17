#!/usr/bin/env bash
# Run the official Plugin Check against exactly what ships: the release zip.
#
# Builds the zip with bin/build-zip.sh (assets, .distignore, production-only
# Composer autoloader), unpacks it into a temporary folder and checks that
# copy, so dev files such as phpcs.xml.dist never show up as false errors and
# nothing that ships is skipped. Plugin Check exits 0 even when it reports
# errors, so this script reads the results and fails on any ERROR row.
#
# The site comes from .dev.env (written by bin/dev-site.sh).
# Adapted from NovaWork's bin/plugin-check.sh.
#
# Usage: bin/plugin-check.sh [--no-build]
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if [[ -f .dev.env ]]; then
	# shellcheck disable=SC1091
	source .dev.env
fi
: "${WEELINE_WP_PATH:?Run bin/dev-site.sh first (it writes .dev.env)}"

WP=(wp)
if [[ -n "${WEELINE_MYSQL_SOCKET:-}" ]]; then
	# Local (localwp.com) runs MySQL on a socket; WP-CLI needs to be told.
	WP=(php -d "mysqli.default_socket=${WEELINE_MYSQL_SOCKET}" -d memory_limit=1G "$(command -v wp)")
fi
WP+=(--path="$WEELINE_WP_PATH")
[[ "$(id -u)" -eq 0 ]] && WP+=(--allow-root)

bash "$ROOT/bin/build-zip.sh" "$@"
ZIP=$(ls -t "$ROOT"/build/weeline-*.zip | head -1)

OUT="$ROOT/build/check"
rm -rf "$OUT"
mkdir -p "$OUT"
UNPACKED="$(mktemp -d)"
trap 'rm -rf "$UNPACKED"' EXIT
COPY="$UNPACKED/weeline"
unzip -q "$ZIP" -d "$UNPACKED"

# Plugin Check runs as a WP-CLI command of the Plugin Check plugin: if it is
# installed but switched off on the site, switch it on for this run and back
# off at the end, even when the run fails.
if "${WP[@]}" plugin is-installed plugin-check 2>/dev/null \
	&& ! "${WP[@]}" plugin is-active plugin-check 2>/dev/null; then
	"${WP[@]}" plugin activate plugin-check --quiet
	trap 'rm -rf "$UNPACKED"; "${WP[@]}" plugin deactivate plugin-check --quiet' EXIT
fi

REPORT="$OUT/report.csv"
"${WP[@]}" plugin check "$COPY" --slug=weeline \
	--format=csv --fields=file,line,type,code,message > "$REPORT" 2>&1 || true

cat "$REPORT"

if grep -q '^Error:' "$REPORT"; then
	echo "Plugin Check could not run (see above)." >&2
	exit 2
fi

errors=$(grep -c ',ERROR,' "$REPORT" || true)
warnings=$(grep -c ',WARNING,' "$REPORT" || true)
echo
echo "Plugin Check: ${errors} error(s), ${warnings} warning(s)."
[[ "$errors" -eq 0 ]]
