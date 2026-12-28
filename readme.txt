=== Weeline – Timeline Animations & Scroll Effects for Elementor ===
Contributors: unistudio
Donate link: https://ko-fi.com/unistudioco
Tags: elementor, animation, scroll animation, timeline, animated text
Requires at least: 6.5
Tested up to: 7.2
Requires PHP: 8.1
Stable tag: 1.2.0
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

A visual timeline and Motion panel for Elementor: entrances, hover, mouse and scroll effects, sticky and animated text. No Elementor Pro needed.

== Description ==

Weeline adds a Motion panel and a Timeline to Elementor. Choose how elements arrive, play a whole section in sequence, react to the pointer and move with the scroll, without writing code. It works with Elementor, the free plugin, and with the theme you already use.

Select any widget or Container, open the Motion panel (Alt+M, or Option+M on a Mac), add an effect and watch it play in the editor. Pick a preset, then adjust its timing and easing.

= Sequence a whole section on the Timeline =

* **Turn a Container into a Timeline** and its elements play one after another, in the order and at the moment you choose.
* **The Timeline dock** sits under the canvas. Each element is a bar: drag it to change when it starts and how long it plays.
* **Play and scrub** the sequence in the editor to check every moment.
* **Markers** on the ruler, **align and distribute** for tidy timing, **copy and paste timing** between elements, and an **A–B loop** to replay one part while you work on it.
* **Starts on page load or when it comes into view.** Repeat it, alternate it, hold the end or fade out before the next round. A repeating Timeline pauses while it is off screen.

= Bring elements in: Entrance, Split Text and Loop =

* **Reveal** with a library of entrance presets in six families: fade, zoom, blur, 3D, rotate and skew, clip and mask.
* **Split Text** brings a heading in word by word, line by line or letter by letter, with an optional mask for the classic editorial reveal.
* **Stagger** plays an element's children one after another.
* **Plays once, every time it enters, or reverses when it leaves.**
* **Loop** keeps an element gently moving after it arrives: float, drift, orbit, pulse, breathe, swing, shake, shimmer and more. Loops pause while off screen, can pause on hover, and can wave through a Container's children.
* **SVG Draw** draws the outlines of an inline SVG in or out, on page load or when it comes into view, and can fade the fill in afterwards. On a Timeline it is a bar in the dock like the rest.

= Respond to the pointer: Hover, Click and Mouse =

* **Hover and Click** presets: grow, shrink, lift, sink, tilt, pop or fade. Trigger them from the element itself or from its parent Container, so a whole card moves its parts together.
* **Hidden until triggered**: an element can stay invisible until the hover or click. Keyboard focus always shows it.
* **Mouse Follow**: the element drifts with the pointer.
* **3D Tilt**: the element tilts towards the pointer, with optional glare and depth layers.
* **Magnetic**: the element is pulled gently towards the pointer, as if by a magnet.
* Mouse effects run on devices with a mouse or trackpad; on touch screens the element stays still.

= Move with the scroll: Scroll Effects, Sticky and Scroll Speed =

* **Scroll Effects**: move up or down, move sideways, fade, blur, rotate and scale an element as the page scrolls. Combine them freely. Each has its own direction, a speed from 0 to 10 and a range on the screen where it runs (by default the whole way through).
* **Sticky**: pin an element while its section scrolls, with a top offset (a different one when scrolling up, if you like) and a clear end: the bottom of its parent or an element you choose.
* **Image Parallax**: a picture, or a Container's background image, drifts inside its frame. Its edges never show and the layout never moves.
* **Scroll Speed**: the element leans with the scroll, more as the visitor scrolls faster, and settles when the page stops.

= Smooth scrolling for the whole site =

* **Smooth scrolling** makes the page glide under the wheel or trackpad, with a smoothness setting from 1 to 10.
* **Smooth anchor links** glide to a section of the same page and stop below your sticky header.
* Both are off until you turn them on in Weeline's settings.

= Pictures that move: the Motion Image widget =

* **Parallax** inside the frame, slower or faster than the page, or sideways.
* **Reveal** from any side, from the center, as a circle or fading up, with a zoom out.
* **Hover**: a zoom, or a second image that fades, slides, zooms, wipes or sharpens in.
* Aspect ratio, focal point, link and caption.

= Headlines that move: the Animated Text widget =

* **Five effects in one widget**: Typewriter, Rotating Words, Split Reveal, Highlight Shape (circle, underline, zigzag, strike, marker and more) and Gradient Sweep.
* Put the moving words anywhere in the sentence, with text before and after them.
* Plays on page load, when it comes into view, or on hover.
* Screen readers hear the whole sentence once, not a heading that keeps changing.

= Start from a ready one: the Motion Library =

* **Browse ready motions and sections** inside the Elementor editor, and watch each one play before you add it.
* **Add a motion** to the element you selected. Your text, images and styles stay as they are.
* **Add a whole section** with its content and its motion. Its images arrive as placeholders for you to replace.
* **One undo** takes back everything an item added.
* Items with a small lock are part of Weeline Pro. All the others work in full with the free plugin.
* The library is online, and Weeline contacts it only when you open it (see External services).

= Everything in one Motion panel =

* **One list of every effect** on the selected element, with Add, search and an editor for each effect.
* **See the curve** of each easing before you choose it.
* **The eye** hides an effect without deleting it.
* **Copy and paste effects** from one element to another.
* **Clear explanations** when two effects would move the same thing, and which one wins.
* **Live Preview in Editor** for each element: turn it off if the editor feels slow. The page and Elementor's Preview always play.
* **Turn off on mobile**: one switch per element. On phones the element simply shows, without motion.
* The same settings are also under Advanced → Weeline in Elementor's own panel.

= Kind to visitors, light on your pages =

* **Respects "reduce motion".** When a visitor's device asks for less motion, entrances land at once, and loops, mouse effects, scroll effects and smooth scrolling stay off. For each Timeline you can choose to fade instead, or to play it as designed when the motion is essential.
* **No flash before animations.** Elements that animate in, and the animated words of Typewriter, Split Reveal and Highlight Shape, stay hidden from the first paint until their animation is ready, so nothing shows, vanishes and comes back. If the script cannot run, everything shows after 1.5 seconds. The rest of the page is never hidden.
* **Loads only where it is used.** Weeline's scripts load on pages that have motion, and on every page only while smooth scrolling or smooth anchor links are on.
* **No jQuery needed:** Weeline's own scripts do not use it.
* **Translation ready.**

= What it is not =

Weeline is not a page builder and not a widget pack. It adds motion to the pages you already build with Elementor, plus two widgets, Animated Text and Motion Image, and an online library of ready motions and sections. It does not restyle your site, and it sends nothing anywhere unless you open that library (see External services). Weeline is an independent plugin by UniStudio. It is not made by, affiliated with or endorsed by Elementor.

= Source code =

Weeline's JavaScript and CSS are built with Vite. Weeline's own unminified source ships in the plugin (assets/src, with package.json, package-lock.json and vite.config.js), and the full development repository is public: https://github.com/unistudioco/weeline

The open-source libraries it bundles are installed from npm at the exact versions listed under Credits (pinned in package-lock.json); their source is in each library's repository.

To build the assets yourself: `npm ci && npm run build`.

== Installation ==

1. Install and activate Elementor, the free plugin. WordPress lists it as required and activates Weeline only once Elementor is active.
2. In WordPress, go to Plugins → Add New Plugin, search for "Weeline", then install and activate it. Or upload the zip under Plugins → Add New Plugin → Upload Plugin.
3. Edit a page with Elementor, select a widget or a Container and press Alt+M (Option+M on a Mac) to open the Motion panel. The same settings are under Advanced → Weeline.
4. Optional: turn on smooth scrolling or smooth anchor links under **Weeline** in the admin menu.

== Frequently Asked Questions ==

= Do I need Elementor Pro? =

No. Weeline works with Elementor, the free plugin. Sticky, scroll effects, mouse effects and animated headlines are all part of Weeline.

= How do I make a Timeline? =

Select a Container and set its Entrance to "Timeline". Give each element inside it an Entrance (Reveal or Split Text), then open the Timeline dock with "Open Timeline Editor" and drag the bars until the timing feels right. Choose whether it plays on page load or when it comes into view.

= Can I see the animations while I edit? =

Yes. Each element has a "Live Preview in Editor" switch, on by default. Entrances, SVG Draw, Hover and Click, Mouse effects and Scroll Effects play in the editor canvas. If the editor feels slow, turn it off for that element: the page and Elementor's Preview still play everything.

= Can I turn the motion off on phones? =

Yes. Turn on "Turn off on mobile" on the element. It covers everything on that element, and on phones it simply shows, without motion. Phones are measured with your Elementor mobile breakpoint.

= What do visitors who prefer less motion see? =

When a device asks for reduced motion, Weeline shows the finished page: entrances land at once, SVG drawings and Animated Text show complete, and loops, mouse effects, scroll effects, Scroll Speed and smooth scrolling stay off. Each Timeline has its own choice: show at once (the default), fade only (same order and timing, nothing moves) or play as designed, for motion that carries meaning.

= Why doesn't my SVG draw? =

SVG Draw needs an inline SVG: an SVG uploaded in the Icon widget, or SVG code pasted into an HTML widget. An SVG added as an image cannot be drawn, and the Motion panel tells you so. Only shapes with an outline (a stroke) are drawn; shapes with a fill only are left as they are.

= Two effects on one element: which one wins? =

Weeline settles it with fixed rules. For example, when an Entrance and a Scroll Effect both move an element, the Scroll Effect owns that movement and the Entrance still plays its other parts, such as the fade. The Motion panel tells you when this happens and why.

= Does Weeline load on every page? =

Its scripts load only on pages that use motion, and on every page only while smooth scrolling or smooth anchor links are on. Every page gets a few lines of CSS and a tiny script at the top that keep animated elements hidden until they are ready.

= What happens to my pages if I deactivate or delete Weeline? =

Your pages keep working: elements show in place, without motion. The motion you set is saved inside each Elementor page, so it plays again if you activate Weeline again, as long as the page was not edited and saved in Elementor while Weeline was off. Animated Text is Weeline's own widget, so it is not shown while Weeline is off. Deleting the plugin removes its settings only if you turned on "Delete data on uninstall" in Weeline's settings.

= Is Weeline translation ready? =

Yes. Every text in the editor, the settings screen and the widgets can be translated. The names of the Motion Library's items come from the library as they are.

= Is there a Pro version? =

Yes. Weeline Pro is a separate, paid plugin. It adds keyframes and per-property tracks, a curve and spring editor, Customize to tune any effect's values, more Timeline starts (scroll, hover and click), scroll scenes with pinning, a horizontal track, per-device control, page transitions, a preloader, a site cursor, saved presets with export and import, the Motion Library's Pro items (with an active licence), and the Pinned Panels, Scroll Swap and Video widgets. Read more at https://weeline.unistudio.co/pro/

The free plugin is complete on its own. It never stops working, never expires, and shows no notices and no popups that open by themselves. Pro appears only inside Weeline: a "Get Pro" link on its row in Plugins and on its settings screen, dimmed entries in the Motion panel's Add list, one line on a Timeline placed inside another Timeline, and items with a small lock in the Motion Library. You can watch a locked item's preview; choosing it opens the Weeline Pro website in a new tab. None of these links sends anything from your site.

== Screenshots ==

1. The Motion panel: every effect on the selected element in one list, with Add and the effect editor.
2. The Timeline dock: each element of a sequence is a bar you drag, with play, scrub and markers.
3. Scroll Effects: move, fade, blur, rotate and scale an element as the page scrolls, each with its own speed and range.
4. The Animated Text widget in the Elementor editor, with its five effects.
5. The Settings screen: smooth scrolling, smooth anchor links and access for AI agents, all off until you turn them on.
6. The Motion Library: ready motions and sections you add from inside the editor. Items with a lock belong to Weeline Pro.

== External services ==

Everything Weeline needs to run ships with the plugin: the animation libraries, icons and styles load from your own site. Your visitors' browsers never contact an outside service because of Weeline.

The Motion Library is the one part that is online. It is a collection of ready motions and sections, served by UniStudio, who make Weeline, at api.unistudio.co. Nothing is requested until someone who is signed in and can edit posts opens the library in the Elementor editor:

* Your site asks for the list of items when the library is opened, then keeps it for 12 hours. It asks again sooner if the service could not be reached or the list was empty (after 15 minutes), or if an item you chose is no longer there. It asks for an item when you add it. A request says which item is wanted, if any, and which version of Weeline is asking. It does not include your site's address, your name, your email or anything from your pages. Like any request on the internet, it comes from an IP address: your server's.
* Pictures (of the items and their authors) load in your own browser from the same server while the library is open, and an item's short video when you point at it or select it. That server sees your browser's IP address and the usual details a browser sends, such as its type and language. It is not told your site's address.

If you never open the library, none of this happens. The service is covered by UniStudio's [terms](https://unistudio.co/terms/) and [privacy policy](https://unistudio.co/privacy-policy/).

== Privacy ==

Weeline does not collect or store any personal data. It sets no cookies and adds no tracking. It makes no requests to outside services on your visitors' side. In the Elementor editor it contacts UniStudio's server only when you open the Motion Library, and that server then sees an IP address, as with any request (see External services).

It keeps its settings in one WordPress option and, once you have opened the Motion Library, a temporary copy of its list of items. The motion you add is saved in each Elementor page, with the rest of the page's settings. In the Elementor editor, your own browser remembers a few preferences in local storage (where the Motion panel sits and how big it is, whether the Timeline dock is open, whether the controls under Advanced → Weeline are folded, and the effects or timing you copied). Nothing is stored for visitors.

== Credits ==

Weeline is built on these open-source libraries, bundled with the plugin:

* [Anime.js](https://animejs.com/) 4.5.0 — MIT licence, source: https://github.com/juliangarnier/anime
* [Lenis](https://github.com/darkroomengineering/lenis) 1.3.29 — MIT licence
* [Alpine.js](https://alpinejs.dev/) 3.17.5, with its dependency @vue/reactivity 3.5.46 — MIT licence, source: https://github.com/alpinejs/alpine and https://github.com/vuejs/core
* [Phosphor Icons](https://phosphoricons.com/) — MIT licence, © Phosphor Icons (the Motion panel's icons; licence text in `assets/src/icons/PHOSPHOR-LICENSE.txt`)

Weeline's own source ships with the plugin in `assets/src/`; each library's source is in the repository linked above, at the version listed.

== Changelog ==

= 1.2.0 =
* New: edit the motion of several elements at once. Select them, open the Motion panel, and what you add, change, hide, remove or paste goes to all of them, in one undo step. A Gap field starts them one after another.
* New: Image Parallax. A picture, or a Container's background image, drifts inside its frame as the page scrolls. Its edges never show.
* New: the Motion Image widget. An image with parallax, a reveal with a zoom out, and a zoom or a second image on hover.
* Fixed: text that moved with a blur could disappear for a moment.
* Fixed: text split by lines could stay hidden when its font loaded late, and could show for a moment before its Timeline began.
* Fixed: a Timeline that follows the scroll could rest at the wrong place when a font loaded late.
* Fixed: "Hidden at first" did nothing on Elementor's new (V4) elements.

= 1.1.0 =
* New: the Motion Library. Browse ready motions and sections inside the Elementor editor, watch them play and add them to your page. Open it from the Motion panel or the round Weeline button in any "Drag widget here" area. It is online, and Weeline contacts it only when you open it (see External services).
* New: export a motion or a whole section as a file and import it on any page or site (right-click an element, then More motion actions).
* New: Dim In, an entrance that starts faint instead of hidden, so the text can be read from the first paint.
* New: AI agents can read and edit an element's motion through WordPress's Abilities API. Off until you turn it on in Weeline's settings.
* Shorter right-click menu: Weeline takes two rows, so Elementor's own actions stay in view.
* Lighter on phones: Weeline starts its motion in small steps, so the page keeps answering taps and scrolls while it loads.
* Smoother Scroll Effects: moving elements are drawn on their own layer instead of being redrawn every frame.
* Fixed: an element with both an entrance and a hover or click effect could end up at the wrong size or place after the first hover.
* Fixed: a hover could leave its element turned by a tiny angle, which made images slightly soft.

= 1.0.0 =
* Initial release.

== Upgrade Notice ==

= 1.2.0 =
Edit several elements at once, Image Parallax and the Motion Image widget. Fixes text that could disappear or stay hidden while it moved.

= 1.1.0 =
Adds the online Motion Library, export and import, and a shorter right-click menu. Fixes elements that ended up out of place when they had both an entrance and a hover.

= 1.0.0 =
Initial release.
