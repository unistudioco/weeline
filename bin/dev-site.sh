#!/usr/bin/env bash
# Build and run a throwaway WordPress dev site for Weeline — in a cloud
# container or on any Linux machine with PHP 8.1+.
#
# What it sets up (idempotent: run it again and it only does what is missing):
#   - MariaDB (from apt if missing), database `weeline_dev`
#   - WP-CLI (/usr/local/bin/wp)
#   - WordPress (latest) in $NM_DEV_DIR (default: ~/weeline-dev)
#   - Elementor and Plugin Check from WordPress.org, active
#   - this repo's Composer and npm packages and built assets
#   - this repo symlinked as wp-content/plugins/weeline, active
#     (and ../weeline-pro as weeline-pro when it has a plugin file)
#   - WordPress served at http://127.0.0.1:${NM_DEV_PORT:-8890}
#   - .dev.env written so bin/plugin-check.sh and the browser tests find it
#
# The site is for tests only: the admin login is admin / admin.
#
# Usage:
#   bin/dev-site.sh            set up (if needed) and start the server
#   bin/dev-site.sh stop       stop the server
#   bin/dev-site.sh reset      stop, delete the site and its database, set up again
#   bin/dev-site.sh v4 on|off  switch Elementor's V4 (atomic) experiment
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DIR="${NM_DEV_DIR:-$HOME/weeline-dev}"
PORT="${NM_DEV_PORT:-8890}"
URL="http://127.0.0.1:${PORT}"
DB="weeline_dev"
DB_USER="weeline_dev"
DB_PASS="weeline_dev"
PID_FILE="$DIR/.server.pid"
LOG="$DIR/.server.log"

say() { printf '\033[1mdev-site:\033[0m %s\n' "$*"; }
fail() { printf 'dev-site: %s\n' "$*" >&2; exit 1; }

as_root() {
	if [[ "$(id -u)" -eq 0 ]]; then "$@"; else sudo "$@"; fi
}

wp_() { wp --path="$DIR" --allow-root --quiet "$@"; }

ensure_mariadb() {
	if ! command -v mariadbd >/dev/null && ! command -v mysqld >/dev/null; then
		say "installing MariaDB"
		as_root env DEBIAN_FRONTEND=noninteractive apt-get update -qq
		as_root env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq mariadb-server mariadb-client >/dev/null
	fi
	if ! mariadb-admin ping --silent 2>/dev/null; then
		say "starting MariaDB"
		as_root mkdir -p /run/mysqld
		as_root chown mysql:mysql /run/mysqld 2>/dev/null || true
		as_root bash -c 'nohup mysqld_safe >/var/log/weeline-mariadb.log 2>&1 &'
		for _ in $(seq 1 30); do
			mariadb-admin ping --silent 2>/dev/null && break
			sleep 1
		done
		mariadb-admin ping --silent 2>/dev/null || fail "MariaDB did not start (see /var/log/weeline-mariadb.log)"
	fi
	as_root mariadb -e "CREATE DATABASE IF NOT EXISTS \`${DB}\`;
		CREATE USER IF NOT EXISTS '${DB_USER}'@'localhost' IDENTIFIED BY '${DB_PASS}';
		GRANT ALL ON \`${DB}\`.* TO '${DB_USER}'@'localhost'; FLUSH PRIVILEGES;"
}

ensure_wp_cli() {
	command -v wp >/dev/null && return
	say "installing WP-CLI"
	curl -fsSL -o /tmp/wp-cli.phar https://raw.githubusercontent.com/wp-cli/builds/gh-pages/phar/wp-cli.phar
	php /tmp/wp-cli.phar --info >/dev/null
	as_root install -m 0755 /tmp/wp-cli.phar /usr/local/bin/wp
}

ensure_wordpress() {
	mkdir -p "$DIR"
	if [[ ! -f "$DIR/wp-load.php" ]]; then
		say "downloading WordPress"
		wp_ core download
	fi
	if [[ ! -f "$DIR/wp-config.php" ]]; then
		wp_ config create --dbname="$DB" --dbuser="$DB_USER" --dbpass="$DB_PASS" --dbhost=localhost --skip-check
		wp_ config set WP_DEBUG true --raw
		wp_ config set WP_DEBUG_LOG true --raw
		wp_ config set WP_DEBUG_DISPLAY false --raw
		wp_ config set SCRIPT_DEBUG true --raw
		wp_ config set WP_ENVIRONMENT_TYPE local
	fi
	if ! wp_ core is-installed 2>/dev/null; then
		say "installing WordPress"
		wp_ core install --url="$URL" --title="Weeline dev" --admin_user=admin \
			--admin_password=admin --admin_email=admin@example.test --skip-email
		wp_ rewrite structure '/%postname%/'
	fi
	wp_ option update siteurl "$URL"
	wp_ option update home "$URL"
}

ensure_plugins() {
	# Zips are fetched with curl rather than `wp plugin install <slug>`: behind
	# an HTTPS proxy that resolves hosts itself (cloud containers), WordPress's
	# own download refuses the URL ("A valid URL was not provided"), because the
	# host does not resolve locally. curl goes through the proxy.
	for slug in elementor plugin-check; do
		if ! wp_ plugin is-installed "$slug"; then
			say "installing $slug"
			local zip
			zip="$(mktemp --suffix=".zip")"
			curl -fsSL -o "$zip" "https://downloads.wordpress.org/plugin/${slug}.latest-stable.zip"
			wp_ plugin install "$zip"
			rm -f "$zip"
		fi
	done
	wp_ plugin activate elementor

	local target="$DIR/wp-content/plugins/weeline"
	[[ -L "$target" || ! -e "$target" ]] || fail "$target exists and is not a symlink"
	ln -sfn "$ROOT" "$target"

	local pro="$ROOT/../weeline-pro"
	if [[ -f "$pro/weeline-pro.php" ]]; then
		ln -sfn "$(cd "$pro" && pwd)" "$DIR/wp-content/plugins/weeline-pro"
	fi

	if [[ -f "$ROOT/weeline.php" && -f "$ROOT/vendor/autoload.php" ]]; then
		wp_ plugin activate weeline
	else
		say "weeline not activated: run composer install (and npm run build) first"
	fi
}

# Composer and npm dependencies for this repo.
#
# In a cloud container, GitHub's download API (api.github.com zipballs,
# codeload) is closed while git clones of public repositories work. Composer
# therefore runs with --prefer-source, and a package published as a download
# only (no git source in composer.lock, e.g. phpstan/phpstan) is built from a
# git checkout of the locked commit and put in Composer's download cache under
# the key Composer looks for. Nothing in the project changes; on a normal
# machine the first `composer install` simply succeeds.
ensure_deps() {
	export COMPOSER_ALLOW_SUPERUSER=1
	if [[ ! -f "$ROOT/vendor/autoload.php" ]]; then
		say "installing Composer packages"
		if ! (cd "$ROOT" && composer install --prefer-source --no-interaction --quiet 2>/dev/null); then
			say "seeding Composer's cache from git for download-only packages"
			local cache
			cache="$(composer config -g cache-files-dir)"
			php -r '
				$lock = json_decode( file_get_contents( $argv[1] ), true );
				foreach ( array_merge( $lock["packages"] ?? array(), $lock["packages-dev"] ?? array() ) as $p ) {
					$url = $p["dist"]["url"] ?? "";
					if ( empty( $p["source"] ) && preg_match( "#^https://api\.github\.com/repos/([^/]+/[^/]+)/zipball/([0-9a-f]{40})$#", $url, $m ) ) {
						echo $p["name"], " ", $m[1], " ", $m[2], " ", sha1( $url ), "\n";
					}
				}' "$ROOT/composer.lock" | while read -r name repo ref key; do
				local tmp
				tmp="$(mktemp -d)"
				git -C "$tmp" init -q
				git -C "$tmp" fetch -q --depth 1 "https://github.com/$repo" "$ref"
				mkdir -p "$cache/$name"
				git -C "$tmp" archive --format=zip --prefix="pkg/" -o "$cache/$name/$key.zip" FETCH_HEAD
				rm -rf "$tmp"
				say "  cached $name @ ${ref:0:7}"
			done
			(cd "$ROOT" && composer install --prefer-source --no-interaction --quiet) || fail "composer install failed"
		fi
	fi
	if [[ ! -d "$ROOT/node_modules" ]]; then
		say "installing npm packages"
		(cd "$ROOT" && npm install --no-audit --no-fund --silent)
	fi
	if [[ ! -f "$ROOT/assets/dist/manifest.json" ]]; then
		say "building assets"
		(cd "$ROOT" && npm run build --silent)
	fi
}

write_dev_env() {
	cat >"$ROOT/.dev.env" <<EOF
# Written by bin/dev-site.sh — local dev settings (git-ignored).
WEELINE_WP_PATH="$DIR"
WEELINE_URL="$URL"
WEELINE_ADMIN="admin:admin"
EOF
}

start_server() {
	if [[ -f "$PID_FILE" ]] && kill -0 "$(cat "$PID_FILE")" 2>/dev/null; then
		say "server already running at $URL"
		return
	fi
	say "starting server at $URL"
	# A plain command after `&` (no `cd … &&` list) so bash execs it directly:
	# a list would leave a waiting subshell holding this script's stdout open.
	(
		cd "$DIR" || exit 1
		nohup wp server --host=127.0.0.1 --port="$PORT" --allow-root >"$LOG" 2>&1 </dev/null &
		echo $! >"$PID_FILE"
	) >/dev/null 2>&1
	for _ in $(seq 1 20); do
		curl -fsS -o /dev/null "$URL/wp-login.php" 2>/dev/null && break
		sleep 0.5
	done
	curl -fsS -o /dev/null "$URL/wp-login.php" || fail "server did not answer (see $LOG)"
}

stop_server() {
	if [[ -f "$PID_FILE" ]]; then
		pkill -P "$(cat "$PID_FILE")" 2>/dev/null || true
		kill "$(cat "$PID_FILE")" 2>/dev/null || true
		rm -f "$PID_FILE"
	fi
	pkill -f "php -S 127.0.0.1:${PORT}" 2>/dev/null || true
	say "server stopped"
}

v4() {
	local state="${1:-}"
	[[ "$state" == on || "$state" == off ]] || fail "usage: bin/dev-site.sh v4 on|off"
	local value=inactive
	[[ "$state" == on ]] && value=active
	wp_ option update elementor_experiment-e_atomic_elements "$value"
	say "Elementor V4 atomic elements: $value"
}

case "${1:-up}" in
	up)
		ensure_mariadb
		ensure_wp_cli
		ensure_wordpress
		ensure_deps
		ensure_plugins
		write_dev_env
		start_server
		say "ready: $URL (admin / admin) — WordPress $(wp_ core version), Elementor $(wp_ plugin get elementor --field=version)"
		;;
	stop) stop_server ;;
	reset)
		stop_server
		ensure_mariadb
		as_root mariadb -e "DROP DATABASE IF EXISTS \`${DB}\`;"
		rm -rf "$DIR"
		exec "$0" up
		;;
	v4) v4 "${2:-}" ;;
	*) fail "unknown command: $1 (up | stop | reset | v4 on|off)" ;;
esac
