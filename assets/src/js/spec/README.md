# The Motion Spec (version 1)

A versioned JSON description of one element's motion and, for a Timeline, its
children's. It is the one format Weeline's copy / paste uses, and the one
saved presets, the Library and assistants read and write. One format, one
validator (`Weeline\Spec` in PHP, `window.weeline.spec` in the editor),
one table kept in step with the controls.

The Spec does not add stored data: every value in it is a setting an element
already has (an `weeline_*` control). It is a readable view of those settings,
grouped by what they do, and a safe way to write them.

## Shape

```json
{
  "spec": 1,
  "element": "a1b2c3",
  "entrance": { "type": "timeline" },
  "timeline": { "trigger": "visible", "repeat": -1, "hold": 1 },
  "children": [
    { "element": "d4e5f6",
      "entrance": { "type": "reveal", "effect": "fade-up", "at": 0, "duration": 0.6, "ease": "smooth" } },
    { "element": "g7h8i9",
      "entrance": { "type": "split", "effect": "fade-up", "at": 0.25,
                    "split": { "by": "words" }, "stagger": { "on": true, "each": 0.05 } },
      "loop": { "on": true, "motion": "pulse" } }
  ]
}
```

- `spec` — the format version, `1`. A Spec without it, or with another
  number, is refused whole.
- `element` — the Elementor element id. Optional on the Spec itself (a copied
  Spec can be written onto any element); required on every child.
- `children` — the elements inside this one, each a node of the same shape.
  `read()` lists them for a Timeline: every element inside it that has motion,
  in page order, a Timeline inside it bringing its own `children`. `write()`
  accepts them on any element; each must be inside it.
- Every other key is a **field path**. A key the Spec leaves out means the
  control's default. `null` means "back to the default" (useful with
  `mode: 'merge'`).

## Fields

Defaults, ranges and choices come from the controls as Elementor registered
them; `describe()` prints them all (with labels and the conditions under which
each one applies, `when`). Types: `enum` (one of the choices), `number` /
`int` (in range), `bool`, `selector`, `text`, `color`, `slider`, `markers`, `effects`,
`off`, `position`, `list`.

| Path | Setting | Type |
|---|---|---|
| `entrance.type` | `weeline_type` | enum: `reveal`, `split`, `timeline` (absent: none) |
| `entrance.effect` | `weeline_effect` | enum: the effect library |
| `entrance.split.by` / `.mask` | `weeline_split_by` / `weeline_split_mask` | enum |
| `entrance.duration` / `.delay` | `weeline_duration` / `weeline_delay` | number, seconds |
| `entrance.ease` | `weeline_ease` | enum: the named easings |
| `entrance.plays` | `weeline_plays` | enum: `once`, `every`, `reverse` |
| `entrance.selector` | `weeline_selector` | selector |
| `entrance.stagger.on` / `.each` | `weeline_stagger` / `weeline_stagger_duration` | bool / number |
| `entrance.at` (+ `entrance.position`) | `weeline_position` | position (below) |
| `timeline.trigger` | `weeline_timeline_trigger` | enum: `autoplay`, `visible` |
| `timeline.replay` / `.reduced` | `weeline_timeline_replay` / `weeline_timeline_reduced` | enum |
| `timeline.delay`, `.repeat`, `.hold`, `.fade`, `.gap` | `weeline_timeline_*` | number (`repeat`: int, -1 = forever) |
| `timeline.alternate` | `weeline_timeline_yoyo` | bool |
| `timeline.markers` | `weeline_timeline_markers` | markers: `[ { "t": 1.2, "name": "Click" } ]` |
| `loop.on`, `.motion`, `.shine`, `.duration`, `.strength`, `.reverse`, `.gap`, `.count`, `.offset`, `.random`, `.organic`, `.origin_x`, `.origin_y`, `.play`, `.wave`, `.wave_delay` | `weeline_loop_*` | Then Loop |
| `interaction.type`, `.by`, `.effect`, `.hidden`, `.hidden_touch`, `.duration`, `.ease`, `.selector` | `weeline_interaction*` | Hover / Click |
| `mouse.follow.*`, `mouse.tilt.*`, `mouse.magnet.*` | `weeline_mouse_*` | Mouse Follow, 3D Tilt, Magnetic |
| `scroll.effects` | `weeline_scroll_fx`, `weeline_sfx_{row}`, `_dir`, `_speed`, `_from`, `_to` | Scroll Effects: `[ { "type": "y", "dir": "up", "speed": 4, "range": [ 0, 100 ] } ]`. `type` is a row (`y`, `x`, `fade`, `blur`, `rot`, `scale`), `dir` one of its directions, `speed` 0–10, `range` `[ from, to ]` in percent (from below to). One item per row, in the rows' order; what an item leaves out takes the control's default; a row that is not in the list is off. `describe()` prints the rows, their directions and every stored setting. |
| `scroll.relative` | `weeline_sfx_relative` | Scroll Effects: `viewport` or `page` |
| `scroll.sticky.*` | `weeline_sticky*` | Sticky |
| `scroll.velocity.on` / `.max` | `weeline_velocity_skew` / `_max` | Scroll Speed |
| `draw.on` | `weeline_draw` | SVG Draw: the master switch (`true` / `false`). Nothing below plays while it is off |
| `draw.start` | `weeline_draw_start` | `view` (default) or `load` |
| `draw.dir` | `weeline_draw_dir` | `in` (default), `out` or `in-out` |
| `draw.duration` · `draw.delay` | `weeline_draw_duration`, `weeline_draw_delay` | Seconds: duration 0.1–10 (1.5), delay 0–10 (0) |
| `draw.ease` | `weeline_draw_ease` | `smooth` (default), `in-out`, `expo`, `sharp`, `overshoot`, `elastic`, `bounce`, `linear` |
| `draw.stagger` | `weeline_draw_stagger` | Seconds between paths, 0–2; 0 is off |
| `draw.fill` | `weeline_draw_fill` | `none` (default) or `fade` |
| `draw.once` | `weeline_draw_once` | `true` (default) plays once; `false` draws again each time it enters |
| `draw.target` | `weeline_draw_target` | CSS selector for the shapes, at most 120 characters, no tags, quotes, `;` or braces. Empty draws every shape in the element |
| `off` | `weeline_off` | the eye: `{ "loop": "yes" }` — effects hidden, and the value that shows each again |
| `mobile_off` | `weeline_mobile_off` | bool |
| `preview` | `weeline_editor_preview` | bool (Live Preview in Editor) |

A colour is a CSS colour, or `{ "global": "globals/colors?id=…" }` for an
Elementor global colour.

A `list` is some of a field's own `options`, for a control that stores an array
of strings (a multiple SELECT): `[ "desktop", "mobile" ]`. The field names its
options itself, a non-empty list of strings: unlike an `enum`'s, they are not
read from the control, and a `list` field without them is not registered. A
list is cleaned to the allowed strings, each once, in the order of `options`,
so two lists that pick the same choices are the same value; an empty list is a
value (none picked) and is the default unless the control has another. A value
that is not a list is refused (`invalid`); an item that is not an allowed string
is dropped (`cleaned`).
The setting is the same array. `describe()` prints the options like an `enum`'s,
`[ { "value", "label" } ]`.

A Spec is an exact image of the settings: a value that is set but not used
right now (Split By on a Reveal, a loop's options while the loop is off) is
kept, so writing back what was read never loses anything.

## Position: `at`

The Timeline engine starts a positioned child at its Sequence Position, in
**seconds from the Timeline's start** (its own Delay comes after); a child
with no position follows the one before, its Delay being the gap. The engine
reads the stored text as a number (`Number( text ) || 0`): relative forms such
as `<` or `+=0.2` — which the control's hint still shows, from the motion
system Weeline comes from — have never been relative here; they start at 0.

So the Spec says what plays, in absolute time:

- `entrance.at` — seconds, a number (0–600). Absent: not placed, it follows.
  `null`: take its place away.
- `entrance.position` — the stored text, present only when it is not the plain
  form of `at` (`"<"`, `"+=0.2"`, `"1.2345"`, `" 0.5"`). It is written back
  only while it still starts at `at`; change `at` and the new `at` is written.

Written, `at` becomes the text the Timeline dock writes: seconds to the
millisecond, no trailing zeros (`0.25` → `"0.25"`).

Why: an assistant, a preset or the Library reasons in absolute time, and the
dock already writes absolute seconds. Converting every position to absolute
numbers on read would change stored data on the next write-back; keeping the
raw text alone would leave writers to guess what `"<"` means. Both together
give an exact round trip *and* a time anyone can compute with. To know when a
child that follows plays, read `context( id )`: a Timeline's `timeline.rows`
are the engine's own map (`in: [ start, end ]`, and `draw: [ start, end ]` for
an SVG Draw; a child with only a Draw has `in: null`).

SVG Draw inside a Timeline plays on the Timeline's clock: `draw.delay` counts
from the element's In start (`in[ 0 ]`), or from the Timeline's start for a
child with only a Draw, and the Draw lasts `draw.duration` (plus its stagger
across the shapes and a fill fade). `draw.start` and `draw.once` are not used
there: the Timeline decides when it plays. A Draw does not move the child
that follows; the Timeline's round runs to its end.

## Writing a Spec

- `mode: 'replace'` (default): the node is the element's whole motion; a
  field it leaves out goes back to its default (what Paste does).
- `mode: 'merge'`: only the fields it names change.
- A child the Spec does not name is left as it is.

Everything is validated first. What cannot be used is left out and reported
(`issues: [ { path, code, message } ]`); a number out of range is brought into
it; text loses tags, script blocks and the characters that would end a value
in the engine's attribute language. Codes: `invalid`, `unknown` (not one of
the choices), `clamped`, `cleaned`, `unclaimed` (no field at that path),
`position`, `version`, `limit`, `depth`, `not-found`, `no-control`, and
`off` (a part given settings but left switched off, so it does not play,
reported at its switch: `entrance.type`, `interaction.type`, `loop.on`…;
by the agent abilities' writer, `Agent\MotionService`).
`strict: true` refuses to write anything when there is an issue.

The whole write is one undo step, with the `label` given as its title in
Elementor's history.

Limits: 200 children, 4 levels, 100 markers (names up to 40 characters),
selectors up to 200 characters, an extension's JSON part up to 64 KB.

When the page is saved, every element's Weeline settings are cleaned again
by the same rules (`Weeline\Spec\SaveGuard`), so nothing written past the
Spec — a script, a tampered clipboard — is stored invalid. A valid value is
never changed; a choice nobody knows that is a plain word is kept (an
extension that is switched off may own it).

## The editor API (`window.weeline` in the Elementor editor)

```js
weeline.spec.read( id, { children: true } )   // → Spec | null
weeline.spec.write( id, spec, { label, mode, strict } )
                                                 // → { ok, changed, issues, spec }
weeline.spec.validate( spec )                 // → { ok, spec, issues }
weeline.spec.describe()                       // fields, effects, easings, loops,
                                                 // interactions, limits, pro
weeline.spec.context( id )                    // the element's tree in the canvas
weeline.spec.toSettings( node, { mode, scope, except } ) / fromSettings( settings )
weeline.spec.register( path, field )          // claim a part from JavaScript
weeline.spec.registerType( type, { clean } )  // an extension type's cleaner
weeline.canvas.preview( id, spec, { mode } )  // play without saving → stop()
```

`context( id )` is read-only: for each element its kind (`type`, `widget`),
`name`, visible `text`, `images` (alt text, size), `rect` (page pixels in the
canvas), whether it has `motion`, and for a Timeline `timeline.rows`.

## Extensions

A part Weeline does not define (Weeline Pro's tracks, clips, Animation
Out, Customize, keyframes, triggers…) survives only when an active extension
claims it. In PHP:

```php
add_filter( 'weeline_spec_schema', function ( array $fields ): array {
	$fields['entrance.tracks'] = array(
		'key'   => 'weeline_tracks',        // its stored setting
		'type'  => 'tracks',           // a type of its own…
		'base'  => 'json',             // …built on a Weeline type
		'pro'   => true,               // describe() lists it as needing Pro
		'clean' => 'my_clean_tracks',  // callable( $value, $field ): mixed — null refuses it
	);
	return $fields;
} );
```

and, for its cleaner in the editor, `weeline.spec.registerType( 'tracks',
{ clean( value, field ) { … } } )`. Weeline's own fields cannot be removed
or changed; `spec`, `element` and `children` are reserved. Choices an
extension adds to a Weeline list (a trigger, an entrance type) come with its
controls and are marked `pro` in `describe()`.

A `json` part is kept in its setting as JSON text. A control that stores an
array instead (an extension's repeater-like data) names `store => 'array'`
(`store: 'array'` in JavaScript): the setting is then the array itself, an
empty one for no value, and it is read back from either form, so text a
version before stored still reads.

A multiple SELECT is a `list`: `$fields['devices'] = array( 'key' => 'weeline_devices',
'type' => 'list', 'options' => array( 'desktop', 'tablet', 'mobile' ) )`, and in
JavaScript `weeline.spec.register( 'devices', { key: 'weeline_devices', type: 'list',
options: [ 'desktop', 'tablet', 'mobile' ] } )`.

## Versions

A change that only adds (a field, a choice, a value form) keeps `"spec": 1`.
A change that would make a version-1 Spec mean something else gets a new
number, and a reader for the old one.
