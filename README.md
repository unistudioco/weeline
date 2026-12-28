# Weeline

Timeline animations and scroll effects for Elementor: a Motion panel and a visual Timeline dock for entrances, hover, mouse and scroll effects, sticky and animated text. No Elementor Pro needed.

## Download

**[Get Weeline on WordPress.org](https://wordpress.org/plugins/weeline/)**, or in WordPress go to **Plugins › Add New Plugin**, search for *Weeline*, then **Install Now** and **Activate**. You need [Elementor](https://wordpress.org/plugins/elementor/) (the free one is enough). Updates arrive in WordPress like any other plugin's.

- Every version is also on the [Releases page](https://github.com/unistudioco/weeline/releases): under *Assets*, take `weeline-<version>.zip` and upload it in **Plugins › Add New Plugin › Upload Plugin**. It installs as `weeline`, so WordPress.org updates it from then on.
- GitHub's green **Code › Download ZIP** installs as `weeline-main`, which WordPress.org will not update. Use it only to try the code.
- Something odd? [Open an issue](https://github.com/unistudioco/weeline/issues).

This is also the development repository of the free plugin. Its description, FAQ and changelog are in [`readme.txt`](readme.txt), in WordPress.org's readme format.

## What it does

- **Timeline**: turn a Container into a sequence; drag each element's bar in the dock to set when it starts and how long it plays.
- **Entrance, Split Text, Loop and SVG Draw**: a library of presets, word, line or letter reveals, and outlines that draw themselves.
- **Hover, Click and Mouse**: hover and click presets, Mouse Follow, 3D Tilt and Magnetic.
- **Scroll**: Scroll Effects, Image Parallax, Sticky and Scroll Speed, plus optional site-wide smooth scrolling and smooth anchor links.
- **Animated Text** widget with five effects, and **Motion Image**, an image with parallax, a reveal and hover effects.
- **Several elements at once**: select them and edit their motion together.
- **Motion Library**: ready-made motions and sections to add from inside the editor.

## Requirements

WordPress 6.5+, PHP 8.1+, Elementor (free).

## Build from source

The plugin's JavaScript and CSS are built with [Vite](https://vite.dev/). The unminified source is in `assets/src`.

```bash
npm ci
npm run build      # writes assets/dist
composer install   # PHP tooling (optional)
```

Tests and checks:

```bash
npm run test:kit       # motion kit, in a headless browser
npm run test:php       # PHP tests, inside a WordPress dev site
npm run test:browser   # frontend and admin, on a real site
composer run lint      # WordPress coding standards
composer run analyse   # PHPStan
composer run plugin-check
```

The PHP, editor and browser tests need a local WordPress site with Elementor; see `bin/dev-site.sh` and `tests/browser/lib.mjs` for the environment they read.

## Extending it

Other plugins extend Weeline only through hooks, filters and `window.weeline`; the JavaScript API is documented at the top of [`assets/src/js/api.js`](assets/src/js/api.js) and the Motion Spec in [`assets/src/js/spec/README.md`](assets/src/js/spec/README.md).

## Licence

GPL-2.0-or-later. See [LICENSE](LICENSE). Bundled libraries (Anime.js, Lenis, Alpine.js) are MIT-licensed; see the Credits in `readme.txt`.
