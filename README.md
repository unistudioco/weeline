# Weeline

Timeline animations and scroll effects for Elementor: a Motion panel and a visual Timeline dock for entrances, hover, mouse and scroll effects, sticky and animated text. No Elementor Pro needed.

This is the development repository of the free plugin. The plugin's page for users is on WordPress.org (link added once it is approved); its description, FAQ and changelog are in [`readme.txt`](readme.txt), which is written in WordPress.org's readme format.

## What it does

- **Timeline**: turn a Container into a sequence; drag each element's bar in the dock to set when it starts and how long it plays.
- **Entrance, Split Text, Loop and SVG Draw**: a library of presets, word, line or letter reveals, and outlines that draw themselves.
- **Hover, Click and Mouse**: hover and click presets, Mouse Follow, 3D Tilt and Magnetic.
- **Scroll**: Scroll Effects, Sticky and Scroll Speed, plus optional site-wide smooth scrolling and smooth anchor links.
- **Animated Text** widget with five effects.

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
