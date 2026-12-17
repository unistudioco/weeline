#!/usr/bin/env node
/**
 * `npm run test:browser`: every tests/browser/*.mjs (not lib.mjs), then every
 * tests/admin/*.mjs, one after another. Exit 1 when any of them fails.
 * Environment: see tests/browser/lib.mjs.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname( fileURLToPath( import.meta.url ) );
const files = [ 'browser', 'admin' ].flatMap( ( dir ) =>
	fs.readdirSync( path.join( here, dir ) ).filter( ( f ) => f.endsWith( '.mjs' ) && 'lib.mjs' !== f ).sort().map( ( f ) => path.join( here, dir, f ) )
);
const failed = [];
for ( const file of files ) {
	const rel = path.relative( path.join( here, '..' ), file );
	console.log( `\n== ${ rel }` );
	if ( 0 !== spawnSync( process.execPath, [ file ], { stdio: 'inherit' } ).status ) failed.push( rel );
}
console.log( failed.length ? `\nFailed: ${ failed.join( ', ' ) }` : `\nAll ${ files.length } browser suites passed` );
process.exit( failed.length ? 1 : 0 );
