import { defineConfig } from 'vite';
import { relative, sep } from 'node:path';

/**
 * Write assets/dist/i18n.json: the source files inside each bundle.
 *
 * WordPress looks up a script's translations by the path of the source file
 * each string came from (that is how language packs name their JSON files).
 * Bundles have hashed names and hold many sources, so PHP reads this map to
 * find them. Same plugin as UniStudio's other plugins use.
 */
function i18nMap() {
	return {
		name: 'weeline-i18n-map',
		generateBundle( _options, bundle ) {
			const chunks = Object.values( bundle ).filter( ( c ) => c.type === 'chunk' );
			const byFile = new Map( chunks.map( ( c ) => [ c.fileName, c ] ) );
			const map = {};
			for ( const entry of chunks.filter( ( c ) => c.isEntry ) ) {
				const files = new Set();
				const seen = new Set();
				const walk = ( chunk ) => {
					if ( ! chunk || seen.has( chunk.fileName ) ) {
						return;
					}
					seen.add( chunk.fileName );
					for ( const id of chunk.moduleIds ) {
						const path = relative( process.cwd(), id ).split( sep ).join( '/' );
						if ( path.startsWith( 'assets/src/' ) && path.endsWith( '.js' ) ) {
							files.add( path );
						}
					}
					// Lazily imported chunks too: their words come with the
					// entry's translations, which are loaded once, up front.
					[ ...chunk.imports, ...chunk.dynamicImports ].forEach( ( file ) => walk( byFile.get( file ) ) );
				};
				walk( entry );
				map[ entry.name ] = [ ...files ].sort();
			}
			this.emitFile( { type: 'asset', fileName: 'i18n.json', source: JSON.stringify( map, null, '\t' ) + '\n' } );
		},
	};
}

// Source in assets/src, built to assets/dist with a manifest PHP reads to
// enqueue hashed files. `base: './'`: lazily imported chunks (runtime modules
// loaded only when a page uses them) are fetched by the browser relative to the
// importing module, under /wp-content/plugins/weeline/assets/dist/.
// The dev server runs on :5176, beside the studio's other projects
// (5173 to 5175 are taken).
//
// Entries are added as the port lands (engineer plan §4.2): frontend, editor
// (the Motion panel), canvas (the editor preview bridge), admin (settings) and
// admin-kit (the look and tools an add-on's page under the Weeline menu shares
// with settings).
export default defineConfig( {
	root: 'assets/src',
	base: './',
	publicDir: false,
	plugins: [ i18nMap() ],
	build: {
		outDir: '../dist',
		emptyOutDir: true,
		manifest: 'manifest.json',
		sourcemap: false,
		rolldownOptions: {
			input: {
				frontend: 'assets/src/js/frontend.js',
				editor: 'assets/src/js/editor.js',
				canvas: 'assets/src/js/canvas.js',
				admin: 'assets/src/js/admin.js',
				'admin-kit': 'assets/src/js/admin-kit.js',
			},
		},
	},
	server: {
		port: 5176,
		strictPort: true,
		cors: true,
		origin: 'http://localhost:5176',
	},
} );
