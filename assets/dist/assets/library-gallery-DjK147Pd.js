import{n as e,r as t,t as n}from"./i18n-SgabxwNO.js";import{a as r,c as i,d as a,f as o,h as s,i as c,l,m as u,n as d,o as f,p,r as m,s as h,t as g,u as _}from"./editor-VivLxQ3p.js";var v=140,y=450,b=(e=``)=>`/weeline/v1/library`+(e?`/`+e:``),x=e=>window.wp.apiFetch({path:b(e)}),S=()=>window.matchMedia(`(prefers-reduced-motion: reduce)`).matches,C=e=>window.elementor?.notifications?.showToast?.({message:e}),w=()=>({hero:n(`Hero`,`weeline`),text:n(`Text`,`weeline`),cards:n(`Cards`,`weeline`),images:n(`Images`,`weeline`),buttons:n(`Buttons`,`weeline`),scroll:n(`Scroll`,`weeline`),backgrounds:n(`Backgrounds`,`weeline`)}),T=e=>w()[e]||e.charAt(0).toUpperCase()+e.slice(1);function E(e){return{container:n(`a container`,`weeline`),heading:n(`a heading`,`weeline`),"text-editor":n(`text`,`weeline`),button:n(`a button`,`weeline`),image:n(`an image`,`weeline`),icon:n(`an icon`,`weeline`),"icon-box":n(`an icon box`,`weeline`),"image-box":n(`an image box`,`weeline`),"icon-list":n(`an icon list`,`weeline`),video:n(`a video`,`weeline`),divider:n(`a divider`,`weeline`)}[e]||String(window.elementor?.widgetsCache?.[e]?.title||e)}function D(e){try{return new Intl.ListFormat(document.documentElement.lang||void 0,{type:`conjunction`}).format(e)}catch{return e.join(`, `)}}var O=e=>(e||[]).reduce((e,t)=>e+1+O(t.children),0),k=null,A=null,j=new Map,M=e=>`<!doctype html><meta name="referrer" content="no-referrer"><style>body{margin:0}video{display:block;width:100vw;height:100vh;object-fit:cover}</style><video src="${u(e)}" autoplay loop muted playsinline></video>`;function N(){let e=u(n(`Search`,`weeline`)),t=u(n(`Category`,`weeline`)),r=u(n(`Close`,`weeline`)),i=`
						<template x-if="it.poster"><img :src="it.poster" alt="" referrerpolicy="no-referrer" loading="lazy" @error="$el.remove()"></template>
						<template x-if="playing === it.id"><iframe :srcdoc="it.clip" sandbox="allow-scripts" referrerpolicy="no-referrer" tabindex="-1" aria-hidden="true"></iframe></template>
						<template x-if="! it.canAdd"><span class="weeline-library__lock">${s(`lock`,14)}</span></template>`;return`
	<header class="weeline-library__head">
		<h2 class="weeline-library__title" id="weeline-library-title">${u(n(`Library`,`weeline`))}</h2>
		<div class="weeline-library__tabs" role="group" aria-labelledby="weeline-library-title">
			<button type="button" :class="{ 'is-on': 'motion' === tab }" :aria-pressed="'motion' === tab" @click="pickTab( 'motion' )">${u(n(`Motions`,`weeline`))}</button>
			<button type="button" :class="{ 'is-on': 'section' === tab }" :aria-pressed="'section' === tab" @click="pickTab( 'section' )">${u(n(`Sections`,`weeline`))}</button>
		</div>
		<label class="weeline-library__field weeline-library__search"><input type="search" x-model="query" placeholder="${e}" aria-label="${e}" @keydown.escape="if ( query ) { $event.preventDefault(); query = '' }"></label>
		<label class="weeline-library__field weeline-library__select"><select x-model="category" aria-label="${t}">
			<option value="">${u(n(`All categories`,`weeline`))}</option>
			<template x-for="c in categoryList" :key="c.id"><option :value="c.id" x-text="c.name"></option></template>
		</select>${o}</label>
		<button type="button" class="weeline-library__close" aria-label="${r}" title="${r}" @click="$root.close()">${s(`x`)}</button>
	</header>

	<div class="weeline-library__body" :aria-busy="'loading' === status" @scroll="tip = ''">
		<template x-if="'loading' === status"><div class="weeline-library__grid" aria-hidden="true">${`<div class="weeline-library__card is-empty"><div class="weeline-library__media"></div></div>`.repeat(6)}</div></template>
		<template x-if="'error' === status"><div class="weeline-library__state" role="alert">
			<p x-text="error"></p>
			<button type="button" class="weeline-library__primary" @click="load()">${u(n(`Try again`,`weeline`))}</button>
		</div></template>
		<template x-if="'ready' === status && ! shown.length"><div class="weeline-library__state">
			<p x-text="query || category ? ${p(n(`Nothing matches.`,`weeline`))} : ${p(n(`Nothing here yet.`,`weeline`))}"></p>
			<template x-if="query || category"><button type="button" class="weeline-library__quiet" @click="query = ''; category = ''">${u(n(`Show everything`,`weeline`))}</button></template>
		</div></template>
		<template x-if="'ready' === status && shown.length"><ul class="weeline-library__grid" role="list">
			<template x-for="it in shown" :key="it.id">
				<li class="weeline-library__card" :data-item="it.id" @pointerenter="rest( it, $event )" @pointerleave="stop( it )">
					<template x-if="! it.link"><button type="button" class="weeline-library__media" :aria-label="it.playLabel" @focus="$el.matches( ':focus-visible' ) && play( it )" @blur="stop( it )" @click="press( it )">${i}</button></template>
					<template x-if="it.link"><a class="weeline-library__media" :href="it.link" target="_blank" rel="noopener noreferrer" :aria-label="it.proLabel" @focus="$el.matches( ':focus-visible' ) && play( it )" @blur="stop( it )">${i}</a></template>
					<div class="weeline-library__row">
						<div class="weeline-library__words">
							<div class="weeline-library__name">
								<h3 x-text="it.title"></h3>
								<template x-if="it.fits"><button type="button" class="weeline-library__help" :aria-label="it.fits" @pointerenter="showTip( $el, it.fits )" @pointerleave="tip = ''" @focus="showTip( $el, it.fits )" @blur="tip = ''" @click="showTip( $el, it.fits )">?</button></template>
							</div>
							<div class="weeline-library__by">
								<span class="weeline-library__face" aria-hidden="true">${s(`user`,16)}<template x-if="it.author.avatar"><img :src="it.author.avatar" alt="" referrerpolicy="no-referrer" loading="lazy" @error="$el.remove()"></template></span>
								<template x-if="it.author.url"><a :href="it.author.url" target="_blank" rel="noopener noreferrer" x-text="it.author.name"></a></template>
								<template x-if="! it.author.url"><span x-text="it.author.name"></span></template>
							</div>
						</div>
						<template x-if="it.canAdd"><button type="button" class="weeline-library__add" :aria-label="it.addLabel" :disabled="! ready" :aria-busy="busy === it.id" @click="add( it )">${u(n(`Add`,`weeline`))}</button></template>
					</div>
				</li>
			</template>
		</ul></template>
	</div>

	<footer class="weeline-library__foot" :class="{ 'is-asking': !! note }">
		<p role="status" x-text="note ? note.text : where"></p>
		<template x-if="note"><div class="weeline-library__acts">
			<button type="button" class="weeline-library__quiet" @click="dismiss()" x-text="note.add ? ${p(n(`Cancel`,`weeline`))} : ${p(n(`OK`,`weeline`))}"></button>
			<template x-if="note.add"><button type="button" class="weeline-library__primary" x-init="$el.focus()" @click="add( note.add, true )">${u(n(`Add anyway`,`weeline`))}</button></template>
		</div></template>
	</footer>

	<div class="weeline-library__tip" aria-hidden="true" x-show="tip" x-text="tip" x-ref="tip"></div>`}function P(){return{status:`loading`,error:``,items:[],tab:`motion`,query:``,category:``,where:``,ready:!1,playing:``,busy:``,tip:``,note:null,timer:0,run:0,show(){this.run++,k=_(),this.busy=``,this.note=null,this.query=``,this.category=``,this.pickTab(k?`motion`:`section`),this.status!==`ready`&&this.load()},hide(){this.run++,this.busy=``,this.tip=``,this.halt()},async load(){let e=this.run;this.status=`loading`,this.error=``;try{let{items:e}=await x();this.items=e.map(e=>this.item(e)).filter(Boolean),this.status=`ready`}catch(t){if(e!==this.run&&this.status===`ready`)return;this.status=`error`,this.error=t?.message||n(`The library could not be reached. Try again in a few minutes.`,`weeline`)}},item(e){let i=[...a().values()].some(e=>e.pro),o=e.tier!==`free`;if(o&&!r()&&!i)return null;let s=e.fits||[];return{...e,canAdd:!o||!!window.weeline?.config?.library?.pro,link:o&&!window.weeline?.config?.library?.pro?r():``,clip:e.preview?M(e.preview):``,fits:s.length?t(n(`Made for %s`,`weeline`),D(s.map(E))):``,playLabel:t(n(`Preview: %s`,`weeline`),e.title),addLabel:t(n(`Add: %s`,`weeline`),e.title),proLabel:t(n(`%s: part of Weeline Pro (opens in a new tab)`,`weeline`),e.title),words:[e.title,e.author.name,T(e.category),...e.tags].join(` `).toLowerCase()}},get inTab(){return this.items.filter(e=>e.kind===this.tab)},get categoryList(){let e=new Set(this.inTab.map(e=>e.category)),t=Object.keys(w());return[...t.filter(t=>e.has(t)),...[...e].filter(e=>e&&!t.includes(e))].map(e=>({id:e,name:T(e)}))},get shown(){let e=this.query.trim().toLowerCase().split(/\s+/).filter(Boolean);return this.inTab.filter(t=>(!this.category||t.category===this.category)&&e.every(e=>t.words.includes(e)))},pickTab(e){this.halt(),this.tab=e,this.category=``,this.note=null;let r=l(k),a=!!k&&i(k);this.ready=e===`section`||a,this.where=e===`section`?k?t(n(`Goes after: %s`,`weeline`),r):n(`Goes at the end of the page`,`weeline`):k?a?h(k)?t(n(`Replaces the motion on: %s`,`weeline`),r):t(n(`Goes on: %s`,`weeline`),r):t(n(`%s cannot take a motion. Select another element`,`weeline`),r):n(`To add a motion, close this and select an element first`,`weeline`)},rest(e,t){window.clearTimeout(this.timer),t.pointerType===`mouse`&&(this.timer=window.setTimeout(()=>this.play(e),v))},play(e,t=!1){!e.clip||!t&&S()||this.playing===e.id||(this.halt(),this.playing=e.id)},stop(e){window.clearTimeout(this.timer),this.playing===e.id&&this.halt()},halt(){window.clearTimeout(this.timer),this.playing=``},press(e){S()&&this.playing===e.id?this.halt():this.play(e,!0)},showTip(e,t){this.tip=t,this.$nextTick(()=>{let{tip:t}=this.$refs,{x:n,y:r}=c(e.getBoundingClientRect(),t.offsetWidth,t.offsetHeight);t.style.left=n+`px`,t.style.top=r+`px`})},dismiss(){this.note=null,this.$root.querySelector(`.weeline-library__search input`)?.focus()},async add(r,i=!1){if(this.busy)return;let a=this.run;this.busy=r.id,this.note=null;let o=j.get(r.id),s=``;try{o??=(await x(r.id)).content,s=d(o),s||j.set(r.id,o)}catch(e){s=e?.message||n(`The library could not be reached. Try again in a few minutes.`,`weeline`)}if(a!==this.run)return;if(this.busy=``,s){this.note={text:s};return}if(o.kind===`motion`&&!i){let{missed:i}=g(k,o.motion);if(i){let a=O(o.motion.children);this.note={add:r,text:i>=a?t(n(`Nothing inside %s matches this motion`,`weeline`),l(k)):t(e(`%1$d of its %2$d parts has no matching element in %3$s`,`%1$d of its %2$d parts have no matching element in %3$s`,i,`weeline`),i,a,l(k))};return}}let c=k;A.close(),o.kind===`motion`&&F(c,`nearest`);let u=m(c,JSON.parse(JSON.stringify(o)));C(u.message),u.added?.length&&window.setTimeout(()=>I(u.added[0]),y)}}}function F(e,t){e.view?.el?.scrollIntoView?.({block:t,behavior:S()?`auto`:`smooth`})}function I(e){try{let t=window.elementor.getContainer(e);window.$e.run(`document/elements/select`,{container:t}),F(t,`start`)}catch{}}function L(){let e=window.Alpine;e.data(`weelineLibrary`,P),A=document.createElement(`dialog`),A.className=`weeline-library`,A.setAttribute(`aria-labelledby`,`weeline-library-title`),A.setAttribute(`x-data`,`weelineLibrary`),e.mutateDom(()=>{A.innerHTML=N(),document.body.appendChild(A)}),e.initTree(A),f(e=>A.setAttribute(`data-theme`,e)),A.addEventListener(`keydown`,e=>e.stopPropagation()),A.addEventListener(`pointerdown`,e=>{if(e.target!==A)return;let t=A.getBoundingClientRect();(e.clientX<t.left||e.clientX>t.right||e.clientY<t.top||e.clientY>t.bottom)&&A.close()}),A.addEventListener(`close`,()=>e.$data(A).hide())}function R(){A||L(),A.open||(window.Alpine.$data(A).show(),A.showModal(),A.querySelector(`.weeline-library__search input`)?.focus())}export{R as open};