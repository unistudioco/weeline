/**
 * Weeline → Settings in wp-admin: Alpine holds the values; Save sends the
 * whole object to POST weeline/v1/settings, which checks each value and
 * answers with every problem by field (Rest\SettingsController).
 *
 * The screen renders inside the normal wp-admin shell (Admin\SettingsPage
 * prints `.wrap` and the mount point). Its styles, Alpine, the toast and the
 * card and field markup come from the admin kit (admin-kit.js), the same
 * ones Weeline Pro's pages use: this bundle depends on it, so the kit has
 * run before this file does, and it starts Alpine after this file has
 * registered `weelineSettings`.
 */
import { __ } from './lib/i18n.js';
import { saveSettings } from './admin/api.js';
import { view, SECTIONS } from './admin/view.js';

const { Alpine, toast } = window.weeline.admin;
const boot = window.weelineSettings || {};

/** Takes the toast now showing away (a save clears the last message before it starts). */
let clearToast = () => {};
const say = ( ...args ) => { clearToast = toast( ...args ); };
const copy = ( v ) => JSON.parse( JSON.stringify( v ) );

/** A number the user typed, as a number; anything else goes as typed so the server can refuse it. */
const asNumber = ( v ) => ( typeof v === 'string' && v.trim() !== '' && Number.isFinite( Number( v ) ) ? Number( v ) : v );

Alpine.data( 'weelineSettings', () => ( {
	values: copy( boot.settings || {} ),
	defaults: copy( boot.defaults || {} ),
	saving: false,
	errors: {},

	/** What goes to the server: every setting, booleans always explicit. */
	payload() {
		const out = {};
		for ( const key of Object.keys( this.defaults ) ) {
			const rule = ( boot.schema || {} )[ key ] || {};
			const value = this.values[ key ];
			if ( rule.type === 'bool' ) {
				out[ key ] = value === true || value === 'true' || value === 1 || value === '1';
			} else if ( rule.type === 'int' ) {
				out[ key ] = asNumber( value );
			} else if ( rule.type === 'int_or_empty' ) {
				out[ key ] = value === null || value === '' ? '' : asNumber( value );
			} else {
				out[ key ] = value;
			}
		}
		return out;
	},

	async save() {
		if ( this.saving ) {
			return;
		}
		this.saving = true;
		this.errors = {};
		clearToast();
		const sent = this.payload();
		try {
			const stored = await saveSettings( sent );
			this.values = copy( stored );
			const adjusted = Object.keys( sent ).some( ( key ) => sent[ key ] !== stored[ key ] );
			say( adjusted
				? __( 'Settings saved. A number outside its range was set to the nearest allowed value.', 'weeline' )
				: __( 'Settings saved.', 'weeline' ), 'check' );
		} catch ( e ) {
			this.errors = e.fields || {};
			say( __( 'The settings were not saved. The stored settings are unchanged.', 'weeline' ), 'x', {
				// WordPress's own "Invalid parameter(s)" line adds nothing to the field messages.
				details: [ ...new Set( ( Object.keys( this.errors ).length ? Object.values( this.errors ) : [ e.message ] ).filter( Boolean ) ) ],
			} );
		} finally {
			this.saving = false;
		}
	},

	/** Put one section's fields back to their defaults (saved with Save). */
	reset( id ) {
		const section = SECTIONS.find( ( s ) => s.id === id );
		for ( const key of section ? section.keys : [] ) {
			this.values[ key ] = copy( this.defaults[ key ] );
			delete this.errors[ key ];
		}
		say( __( 'Defaults restored for this section. Save changes to apply them.', 'weeline' ), 'info' );
	},
} ) );

const root = document.getElementById( 'weeline-settings-root' );
if ( root ) {
	root.innerHTML = view();
}
