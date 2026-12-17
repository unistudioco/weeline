/**
 * Serves the motion kit's test page (never part of the plugin build or the
 * release zip: tests/ is in .distignore).
 *
 *     node tests/kit/run.mjs        (starts this server itself)
 *     npx vite --config tests/kit/vite.config.js   (to open it by hand)
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname( fileURLToPath( import.meta.url ) );

export default {
	root: here,
	server: {
		port: 5180,
		strictPort: true,
		fs: { allow: [ path.resolve( here, '../..' ) ] },
	},
	logLevel: 'warn',
};
