import{t as e}from"./module.esm-stJ4KnaK.js";import{t}from"./i18n-SgabxwNO.js";var n=e=>String(e).replace(/&/g,`&amp;`).replace(/</g,`&lt;`).replace(/>/g,`&gt;`).replace(/"/g,`&quot;`).replace(/'/g,`&#039;`),r={check:`<path d="M4 12.5l5 5L20 6.5"/>`,x:`<path d="M6 6l12 12M18 6L6 18"/>`,info:`<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.01"/>`},i=(e,t=16)=>`<svg class="weeline-ic" style="--weeline-is:${Number(t)||16}px" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${r[e]||r.info}</svg>`,a={check:`success`,x:`error`,info:`info`},o=6e3,s=null,c=null,l=0;function u(){return s&&s.isConnected||(s=document.createElement(`div`),s.className=`weeline-toasts`,s.setAttribute(`role`,`status`),s.setAttribute(`aria-live`,`polite`),s.setAttribute(`aria-atomic`,`true`),(document.querySelector(`.weeline-admin`)||document.body).appendChild(s)),s}var d=()=>{u()};function f(){window.clearTimeout(l),c&&=(c.remove(),null)}function p(e,n=`info`,r={}){f();let s=a[n]||`info`,d=document.createElement(`div`);d.className=`weeline-toast weeline-toast--${s}`;let p=document.createElement(`span`);p.innerHTML=i(a[n]?n:`info`);let m=document.createElement(`div`),h=document.createElement(`span`);h.textContent=String(e),m.appendChild(h);let g=(r.details||[]).filter(Boolean);if(g.length){let e=document.createElement(`ul`);for(let t of g){let n=document.createElement(`li`);n.textContent=String(t),e.appendChild(n)}m.appendChild(e)}let _=document.createElement(`button`);return _.type=`button`,_.className=`weeline-toast__x`,_.setAttribute(`aria-label`,t(`Dismiss`,`weeline`)),_.innerHTML=i(`x`,14),_.addEventListener(`click`,f),d.append(p,m,_),u().appendChild(d),c=d,s!==`error`&&(l=window.setTimeout(f,o)),()=>{c===d&&f()}}var m=(e,t,n,r)=>`
		<div class="weeline-srow">
			<div class="weeline-srow-l">
				<label class="weeline-slabel" for="weeline-${e}">${t}</label>
				<p class="weeline-shelp" id="weeline-${e}-help">${n}</p>
			</div>
			<div class="weeline-srow-c">
				${r}
				<p class="weeline-serr" role="alert" x-show="errors.${e}" x-text="errors.${e}"></p>
			</div>
		</div>`,h=Object.freeze({esc:n,card:(e,t,n,r,i=``)=>`
	<section class="weeline-scard" id="weeline-section-${e}" aria-labelledby="weeline-s-${e}">
		<div class="weeline-scard-h">
			<div>
				<h3 id="weeline-s-${e}">${t}</h3>
				<p class="weeline-scard-intro">${n}</p>
			</div>${i}
		</div>${r}
	</section>`,row:m,switchRow:(e,t,n)=>m(e,t,n,`
				<span class="weeline-switch">
					<input type="checkbox" role="switch" id="weeline-${e}" x-model="values.${e}" aria-describedby="weeline-${e}-help">
					<span class="weeline-switch__track" aria-hidden="true"></span>
				</span>`),numberRow:(e,t,n,r,i=``)=>m(e,t,n,`
				<div class="weeline-unit">
					<input type="number" class="weeline-input" id="weeline-${e}" x-model="values.${e}" ${r} aria-describedby="weeline-${e}-help" :aria-invalid="errors.${e} ? 'true' : 'false'">
					${i?`<span>${i}</span>`:``}
				</div>`)}),g=Object.freeze({Alpine:e,toast:p,icon:i,ui:h});window.weeline=Object.assign(window.weeline||{},{admin:g}),window.Alpine=e,window.dispatchEvent(new CustomEvent(`weeline:admin-ready`,{detail:g}));var _=!1,v=()=>{_||(_=!0,d(),e.start())};document.readyState===`complete`?v():(document.addEventListener(`DOMContentLoaded`,v,{once:!0}),window.addEventListener(`load`,v,{once:!0}));