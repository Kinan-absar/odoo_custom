/** @odoo-module **/
// ABSAR Alomran website. One boot() for every page; it returns a stop() that puts the page
// back exactly as Odoo rendered it, so the website editor never saves anything this file changed.
import publicWidget from "@web/legacy/js/public/public_widget";
import { session } from "@web/session";

// Odoo guesses the phone code from the visitor's location. The company works in Saudi Arabia, so it is always +966.
if (document.querySelector(".absar-head")) session.geoip_phone_code = 966;

const LIB = "/absar_website/static/film3d/";
const VERSION = "?v=18.0.1.0.4";

export function boot(page) {
const root=document.documentElement, $$=(s,p=page)=>[...p.querySelectorAll(s)], one=(s,p=page)=>p.querySelector(s);
const ctl=new AbortController(), signal=ctl.signal, ends=[]; let alive=true;
const calm=matchMedia('(prefers-reduced-motion:reduce)').matches, wide=matchMedia('(min-width:901px)');
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x)), topOf=e=>e.getBoundingClientRect().top+scrollY;
const wrap=one('#wrap.absar'), film=wrap&&one('.film',wrap), projects=wrap&&one('.gantt',wrap), services=wrap&&one('.cutaway',wrap), form=wrap&&one('form.absar-form',wrap);
// Sections this file rewrites. Each is replaced by its untouched copy on stop().
const pristine=wrap?$$('.film,.inside,.work,.partners,.firm,.bars,.sv',wrap).map(e=>[e,e.cloneNode(true)]):[];
root.classList.add('absar-js');

// ---- header
const nav0=one('.ab-nav'), nav=one('#absar-nav'), menu=one('.menu',nav0), toned=wrap?$$('[data-tone]',wrap):[];
const toggle=open=>{nav.classList.toggle('ab-open',open);menu.setAttribute('aria-expanded',open)};
menu.addEventListener('click',()=>{toggle(!nav.classList.contains('ab-open'));roll()},{signal});
nav.addEventListener('click',e=>{if(e.target.closest('a'))toggle(false)},{signal});
addEventListener('keydown',e=>{if(e.key==='Escape'&&nav.classList.contains('ab-open')){toggle(false);menu.focus()}},{signal});
let prev=scrollY;
const setTone=()=>{let tone='light';for(const e of toned)if(e.getClientRects().length&&e.getBoundingClientRect().top<=44)tone=e.dataset.tone;nav0.classList.toggle('ab-dark',tone==='dark')};
const head=(from,small,solid)=>{const y=scrollY,shown=nav.classList.contains('ab-open');setTone();nav0.classList.toggle('ab-small',y>small);nav0.classList.toggle('solid',solid||y>from||shown);nav0.classList.toggle('away',y>from+190&&y>prev+2&&!shown||(y>from&&y===prev&&nav0.classList.contains('away')));prev=y};
let roll=()=>head(8,60,!wrap||!!form), layout=()=>roll();

// ---- the 3D model, fetched only by the pages that show it
let engine=null, canvas=null, asked=false, onEngine=()=>{};
const load3d=()=>{if(asked)return;asked=true;import(LIB+'film.js'+VERSION).then(m=>{if(!alive)return;engine=m.startFilm(m.THREE,canvas,{small:!wide.matches});addEventListener('resize',()=>engine.resize(),{signal});onEngine()}).catch(e=>{console.warn('ABSAR: the 3D model could not start, photos are shown instead.',e);if(alive)onEngine()})};
ends.push(()=>{try{engine?.renderer.dispose();engine?.renderer.forceContextLoss()}catch{/* already gone */}});

// Venetian blind: the new photograph turns in, slat by slat, like the towers in the logo
const blind=li=>{const im=li.querySelector('img');if(!im||calm)return;li.querySelector('.blind')?.remove();const run=()=>{const w=im.offsetWidth,h=im.offsetHeight,N=Math.max(6,Math.round(w/70));if(!w)return;const k=Math.max(w/im.naturalWidth,h/im.naturalHeight),bw=im.naturalWidth*k,bh=im.naturalHeight*k,b=document.createElement('span');b.className='blind';b.dir='ltr';b.style.cssText=`width:${w}px;height:${h}px;left:${im.offsetLeft}px;top:${im.offsetTop}px`;
  const oy=li.querySelector('.tall')&&wide.matches?0:(h-bh)/2;for(let i=0;i<N;i++){const s=document.createElement('i');s.style.cssText=`--i:${i};background-image:url(${im.currentSrc||im.src});background-size:${bw}px ${bh}px;background-position:${(w-bw)/2-i*w/N}px ${oy}px`;b.append(s)}
  im.classList.add('hidepic');im.parentNode.append(b);setTimeout(()=>{im.classList.remove('hidepic');b.remove()},760+N*45+40)};im.complete&&im.naturalWidth?run():im.addEventListener('load',run,{once:true})};

if(film){
const glOK=window.absarGL!==undefined?window.absarGL:(()=>{try{return !!document.createElement('canvas').getContext('webgl2')}catch{return false}})();
let flat=!glOK;root.classList.toggle('absar-live',!flat);
const END=6.35, reals=$$('.real',film), bar=one('.track i',film), chs=$$('.ch',film), stops=$$('.stops button',film);
canvas=one('.scene',film);
const span=()=>film.offsetHeight-innerHeight, goal=()=>clamp((scrollY-topOf(film))/span(),0,1)*END;
const goTo=p=>scrollTo({top:topOf(film)+p/END*span(),behavior:calm?'auto':'smooth'});
for(const e of $$('[data-p]'))e.addEventListener('click',ev=>{ev.preventDefault();goTo(+e.dataset.p)});
let p=goal(), born=0, lastT=0, slow=0, frames=0;
const REST=[0,1.05,2.02,2.9,4.1,END];
const words2=q=>{
  for(const c of chs){const a=+c.dataset.from,b=+c.dataset.to,o=clamp(Math.min((q-a)/.12,(b-q)/.12),0,1);c.style.opacity=o;c.style.visibility=o>.01?'visible':'hidden';c.style.transform=calm?'':`translateY(${(q<(a+b)/2?1:-1)*(1-o)*26}px)`}
  const r=clamp((q-5.42)/.42,0,1);const m=r>=1?'none':'';for(const x of reals){x.style.opacity=r>0?1:0;x.style.setProperty('--o',r);x.style.maskImage=m;x.style.webkitMaskImage=m}
  bar.style.transform=`scaleX(${clamp(q/6.2,0,1)})`;let n=0;[.5,1.45,2.4,3.3,4.75].forEach(x=>{if(q>=x)n++});stops.forEach((s,i)=>{s.classList.toggle('now',i===n);s.setAttribute('aria-current',i===n?'step':'false')})};
const frame=t=>{if(!alive||flat)return;requestAnimationFrame(frame);
  const dt=Math.min(.1,(t-lastT)/1000);lastT=t;let g=goal();if(calm)g=REST.reduce((a,b)=>Math.abs(b-g)<Math.abs(a-g)?b:a);
  p=calm?g:Math.abs(g-p)<.0005?g:p+(g-p)*(1-Math.exp(-dt*6));
  const seen=film.getBoundingClientRect().bottom>0;if(!seen)return;words2(p);
  if(engine&&p<5.9&&!document.hidden){if(!born)born=t;engine.set(p,calm?0:t/1000,root.dir==='rtl',calm?1:clamp((t-born)/3600,0,1),true);
    if(dt<.1&&++frames>20&&frames<900){slow=slow*.94+dt*.06;if(slow>.034&&frames%60===0){engine.lower();}}}};

// no 3D on this device: the same chapters as a plain page, photograph first
const flatten=()=>{flat=true;root.classList.remove('absar-live');for(const e of [...chs,...reals,bar])e.removeAttribute('style');layout()};
if(!flat){words2(p);requestAnimationFrame(frame)}
onEngine=()=>{if(engine)film.classList.add('ready');else flatten()};if(!flat)load3d();

const inside=one('.inside'), reel=one('.reel'), work=one('.work'), rows=$$('.list li',work), say=one('.say');
const pick=i=>rows.forEach((r,k)=>{if(r.classList.contains('on')===(k===i))return;r.classList.toggle('on',k===i);r.querySelector('button').setAttribute('aria-expanded',k===i);if(k===i)blind(r)});

let shift=0;const pics=$$('li',reel);
const split=()=>{if(calm)return;const w=say.textContent.split(' ');say.replaceChildren(...w.flatMap((x,i)=>{const s=document.createElement('span');s.textContent=x;return i?[' ',s]:[s]}));say.classList.add('lit')};

split();const lit=[...say.children];
roll=()=>{
  if(inside.classList.contains('slide')){const b=inside.getBoundingClientRect();if(b.top<innerHeight&&b.bottom>0){const s=root.dir==='rtl'?1:-1,x=s*clamp(-b.top/Math.max(1,shift),0,1)*shift;reel.style.transform=`translate3d(${x}px,0,0)`;
    // the photographs hang on the inside of the tube: they turn towards you at the edges
    for(const e of pics){const c=e.offsetLeft+e.offsetWidth/2+x+(s>0?reel.offsetLeft:0),d=clamp((c-innerWidth/2)/innerWidth,-1.3,1.3),far=Math.max(0,Math.abs(d)-.12);e.style.transform=`translateZ(${far*far*330}px) rotateY(${-Math.sign(d)*far*46}deg)`}}}
  if(work.classList.contains('steps')){const r=work.getBoundingClientRect(),q=-r.top/(r.height-innerHeight);if(q>-.2&&q<1.2)pick(clamp(Math.floor(q*rows.length*.92+.04),0,rows.length-1))}
  if(!calm){const r=say.getBoundingClientRect(),q=clamp((innerHeight*.88-r.top)/(r.height+innerHeight*.3),0,1),w=[...say.children];w.forEach((e,i)=>e.classList.toggle('y',i<q*w.length))}
  const past=topOf(film)+span();head(past,innerHeight*.25,flat)};
layout=()=>{const tall=innerHeight>=700, on=wide.matches&&!calm&&tall;inside.classList.toggle('slide',on);work.classList.toggle('steps',on||!wide.matches&&!calm&&innerHeight>=500);
  inside.style.height='';reel.style.transform='';for(const e of pics)e.style.transform='';if(on){shift=Math.max(0,reel.scrollWidth-innerWidth);inside.style.height=innerHeight+shift+'px'}roll()};
rows.forEach((li,i)=>li.querySelector('button').addEventListener('click',()=>{
  if(work.classList.contains('steps'))scrollTo({top:topOf(work)+(i+.35)/rows.length/.92*(work.offsetHeight-innerHeight),behavior:'smooth'});
  else{pick(i);if(!wide.matches)scrollTo({top:topOf(li)-84,behavior:calm?'auto':'smooth'})}}));

const ring=one('.ring'), under=one('.under');
if(!calm){const ul=ring.querySelector('ul'),M=ul.children.length;for(const e of [...ul.children]){const k=e.cloneNode(true);k.setAttribute('aria-hidden','true');ul.append(k)}
  const li=[...ul.children],N=li.length,step=360/N,hold=document.querySelector('[data-hold]'),front2=under.querySelector('.front');
  ring.classList.add('spin');under.classList.add('spin');let ang=0,to=null,R=0,drag=null,over=false,front=-1,seen=false,last=0;
  const size=()=>{const w=innerWidth<700?230:Math.min(340,innerWidth*.235);ring.style.setProperty('--w',w+'px');ring.style.setProperty('--ht',w*.78+'px');R=(w+(innerWidth<700?16:34))/2/Math.tan(Math.PI/N);front=-1};
  // Every panel is placed by itself (no nested 3D scene), so Safari draws the ring exactly like Chrome.
  const say2=()=>{const i=((Math.round(ang/step)%N)+N)%N,ar=root.dir==='rtl';const k=i+(ar?.5:0),P=1400;li.forEach((e,j)=>{const a=((j*step-ang)%360+540)%360-180,show=Math.abs(a)<=62;e.style.visibility=show?'visible':'hidden';if(show){const q=a*Math.PI/180,s=P/(P-R*(1-Math.cos(q)));e.style.transform=`translateX(${(R*Math.sin(q)*s).toFixed(2)}px) scale(${s.toFixed(4)}) perspective(${P}px) rotateY(${(-a).toFixed(3)}deg)`}});if(k===front)return;front=k;li.forEach((e,j)=>e.classList.toggle('at',j===i));front2.innerHTML=li[i].querySelector('.cap').innerHTML};
  size();say2();addEventListener('resize',size,{signal});const io=new IntersectionObserver(e=>{seen=e[0].isIntersecting});io.observe(ring);ends.push(()=>io.disconnect());
  const spin=t=>{if(!alive)return;requestAnimationFrame(spin);const dt=Math.min(.05,(t-last)/1000);last=t;if(!seen)return;if(to!==null){ang+=(to-ang)*(1-Math.exp(-dt*7));if(Math.abs(to-ang)<.05){ang=to;to=null}}else if(!drag&&!over&&!hold.classList.contains('on-hold'))ang+=dt*5;say2()};requestAnimationFrame(spin);
  hold.classList.remove('on-hold');hold.addEventListener('click',()=>hold.classList.toggle('on-hold'));
  for(const b of $$('[data-turn]'))b.addEventListener('click',()=>{hold.classList.add('on-hold');to=(Math.round((to??ang)/step)+ +b.dataset.turn)*step});
  ring.addEventListener('pointerenter',e=>{over=e.pointerType==='mouse'});ring.addEventListener('pointerleave',()=>over=false);
  ring.addEventListener('pointerdown',e=>{drag={x:e.clientX,a:ang};to=null;ring.setPointerCapture(e.pointerId)});ring.addEventListener('pointermove',e=>{if(drag)ang=drag.a-(e.clientX-drag.x)*.075});
  const up=()=>{if(drag){to=Math.round(ang/step)*step;drag=null}};ring.addEventListener('pointerup',up);ring.addEventListener('pointercancel',up)}
}

if(projects){
canvas=document.createElement('canvas');canvas.className='scene';canvas.setAttribute('aria-hidden','true');
const explore=(()=>{const box=document.querySelector('.explore'),hold=box.querySelector('.grip'),what=box.querySelector('.what'),btns=$$('[data-mode]',box);
  const SET={done:{steel:1,mep:1,skin:1,fit:1,draw:0,blank:0,inside:0},steel:{steel:1,mep:0,skin:0,fit:0,draw:0,blank:0,inside:0},mep:{steel:1,mep:1,skin:0,fit:0,draw:0,blank:0,inside:0},plan:{steel:0,mep:0,skin:0,fit:0,draw:1,blank:1,inside:0},inside:{steel:1,mep:1,skin:1,fit:1,draw:0,blank:0,inside:1}};
  const now={...SET.done},cam={az:-2.25,el:.2,d:84,yaw:0,pit:0,mix:0},to={...cam};let mode='done',on=false,last=0,drag=null,idle=0;
  const tell=()=>{const b=btns.find(b=>b.dataset.mode===mode);for(const s of what.children)s.hidden=s.dataset.for!==mode};
  for(const b of btns)b.addEventListener('click',()=>{mode=b.dataset.mode;for(const q of btns)q.setAttribute('aria-pressed',q===b);to.mix=mode==='inside'?1:0;if(mode==='inside'){to.yaw=0;to.pit=0}idle=0;tell()});
  hold.addEventListener('pointerdown',e=>{drag={x:e.clientX,y:e.clientY};hold.setPointerCapture(e.pointerId)});
  const turn=(dx,dy)=>{idle=0;if(mode==='inside'){to.yaw=to.yaw+dx*.0032;to.pit=clamp(to.pit+dy*.0024,-.5,.5)}else{to.az+=dx*.0052;to.el=clamp(to.el+dy*.003,.05,1.1)}};
  hold.addEventListener('pointermove',e=>{if(!drag)return;turn(e.clientX-drag.x,e.clientY-drag.y);drag={x:e.clientX,y:e.clientY}});
  const up=()=>drag=null;hold.addEventListener('pointerup',up);hold.addEventListener('pointercancel',up);
  hold.addEventListener('keydown',e=>{const k={ArrowLeft:[-40,0],ArrowRight:[40,0],ArrowUp:[0,40],ArrowDown:[0,-40]}[e.key];if(k){e.preventDefault();turn(...k)}});
  const tick=t=>{if(!on||!alive)return;requestAnimationFrame(tick);const dt=Math.min(.05,(t-last)/1000);last=t;const r=box.getBoundingClientRect();if(r.bottom<0||r.top>innerHeight||document.hidden)return;
    const k=calm?1:1-Math.exp(-dt*3.2),q=calm?1:1-Math.exp(-dt*7);idle+=dt;if(!calm&&!drag&&idle>2.5&&mode!=='inside')to.az+=dt*.045;
    for(const n in now)now[n]+=(SET[mode][n]-now[n])*k;for(const n in cam)cam[n]+=(to[n]-cam[n])*(n==='mix'?k*.8:q);
    const cx=0,cy=8,cz=-22,d=cam.d*(innerWidth<innerHeight?1.15:1),o=[cx+Math.cos(cam.az)*Math.cos(cam.el)*d,cy+Math.sin(cam.el)*d,cz-Math.sin(cam.az)*Math.cos(cam.el)*d];
    const m=cam.mix*cam.mix*(3-2*cam.mix),i=[-1.5,11.1,-86],il=[i[0]+Math.sin(cam.yaw)*30,i[1]-Math.sin(cam.pit)*30,i[2]+Math.cos(cam.yaw)*30],L=(a,b)=>a+(b-a)*m;
    // the way in goes through the open back end of the tube
    const via=[0,11.2,-150],P=m<.5?o.map((a,n)=>a+(via[n]-a)*m*2):via.map((a,n)=>a+(i[n]-a)*(m*2-1));
    engine.set(0,calm?0:t/1000,false,1,true,{...now,c:P,t:[L(cx,il[0]),L(cy,il[1]),L(cz,il[2])],f:L(36,66)})};
  return{wake(){if(!box.closest('.ab-open').hidden)this.start()},start(){tell();load3d();if(!engine||on)return;box.prepend(canvas);box.classList.add('ready');on=true;engine.resize();requestAnimationFrame(t=>{last=t;tick(t)})},stop(){if(!on)return;on=false;box.classList.remove('ready');canvas.remove()},tell}})();


onEngine=()=>explore.wake();
const gantt=document.querySelector('.gantt'), barRows=$$('li',gantt).filter(e=>e.dataset.sector);
const grow=()=>{if(calm)return;barRows.forEach((r,i)=>r.querySelector('.len').animate([{clipPath:'inset(0 100% 0 0)'},{clipPath:'inset(0 0 0 0)'}].map(k=>root.dir==='rtl'?{clipPath:k.clipPath.replace('0 100% 0 0','0 0 0 100%')}:k),{duration:900,delay:120+i*70,easing:'cubic-bezier(.2,0,0,1)',fill:'backwards'}))};
const openBar=(r,on,o=r.querySelector('.ab-open'),b=r.querySelector('button'))=>{r.hidden=false;
  for(const q of barRows){q.querySelector('.ab-open').hidden=true;q.classList.remove('is-open');q.querySelector('button').setAttribute('aria-expanded','false')}
  if(on){o.hidden=false;r.classList.add('is-open');b.setAttribute('aria-expanded','true');if(r===barRows[0])explore.start();else{explore.stop();blind(o)}const t=r.getBoundingClientRect();if(t.top<90||t.bottom>innerHeight)scrollTo({top:scrollY+t.top-100,behavior:calm?'auto':'smooth'})}else explore.stop()};
for(const r of barRows)r.querySelector('button').addEventListener('click',()=>openBar(r,r.querySelector('.ab-open').hidden));
for(const c of $$('[data-filter]'))c.addEventListener('click',()=>{for(const q of $$('[data-filter]'))q.setAttribute('aria-pressed',q===c);for(const r of barRows)r.hidden=c.dataset.filter!=='all'&&r.dataset.sector!==c.dataset.filter;grow()});


grow();
const direct=()=>{if(location.hash==='#taakad')openBar(barRows[0],true)};direct();addEventListener('hashchange',direct,{signal});
const zoom=one('.zoom'), zs=$$('[data-zoom]');let zi=0;
const zset=n=>{zi=(n+zs.length)%zs.length;const m=zs[zi].querySelector('img');zoom.querySelector('img').src=m.src;zoom.querySelector('img').alt=m.alt;zoom.querySelector('p').textContent=zs[zi].querySelector('span').textContent};
zs.forEach((b,i)=>b.addEventListener('click',()=>{zset(i);zoom.showModal()}));
zoom.addEventListener('click',e=>{const z=e.target.closest('[data-z]');if(z)+z.dataset.z?zset(zi+ +z.dataset.z):zoom.close();else if(e.target===zoom)zoom.close()});
zoom.addEventListener('keydown',e=>{const d={ArrowRight:1,ArrowLeft:-1}[e.key];if(d)zset(zi+(root.dir==='rtl'?-d:d))});

ends.push(()=>zoom.close());
}

if(services){
const cuts=$$('.cut'), away=document.querySelector('.cutaway');
const openCut=n=>{cuts.forEach((c,i)=>c.setAttribute('aria-pressed',i===n));const N=cuts.length,big=innerWidth<700?55:58,w=cuts.map((_,i)=>n<0?100/N:i===n?big:(100-big)/(N-1));let x=0;cuts.forEach((c,i)=>{c.style.setProperty('--a',i?x+'%':'-12%');x+=w[i];c.style.setProperty('--b',i===N-1?'112%':x+'%');c.style.setProperty('--mid',x-w[i]/2+'%');c.classList.toggle('thin',n>=0&&i!==n)})};
const restCut=()=>openCut(wide.matches?-1:1);restCut();wide.addEventListener('change',restCut,{signal});cuts.forEach((c,i)=>{c.addEventListener('click',()=>openCut(i));c.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse')openCut(i)})});away.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse')restCut()});

}

// ---- request form: friendly messages first, then Odoo's own form code sends it
if(form){
const check=f=>{const v=f.validity,m=v.valueMissing?'need':v.typeMismatch?'mail':'',p=document.getElementById(f.id+'-err');
  p.textContent=m?one(`[data-word="${m}"]`,form).textContent:'';p.hidden=!m;f.classList.toggle('bad',!!m);if(m){f.setAttribute('aria-invalid','true');f.setAttribute('aria-describedby',p.id)}else{f.removeAttribute('aria-invalid');f.removeAttribute('aria-describedby')}return !m};
const fields=$$('input:not([type=radio]):not([type=hidden]),textarea',form);
const gate=e=>{const bad=fields.filter(f=>!check(f));if(bad.length){e.preventDefault();e.stopImmediatePropagation();bad[0].focus()}else{const t=one('[data-title]',form),k=one('.kinds input:checked',form);if(t&&k)t.value=t.dataset.title+': '+k.value}};
form.parentNode.addEventListener('click',e=>{if(e.target.closest('.s_website_form_send'))gate(e)},{signal,capture:true});
form.parentNode.addEventListener('submit',gate,{signal,capture:true});
form.addEventListener('focusout',e=>{if(e.target.classList.contains('bad'))check(e.target)},{signal});
ends.push(()=>{for(const f of fields){f.classList.remove('bad');f.removeAttribute('aria-invalid');f.removeAttribute('aria-describedby');const p=document.getElementById(f.id+'-err');p.textContent='';p.hidden=true}const t=one('[data-title]',form);if(t)t.value=t.dataset.title});
}

root.classList.remove('absar-wait');layout();addEventListener('scroll',()=>roll(),{passive:true,signal});addEventListener('resize',()=>layout(),{signal});addEventListener('load',()=>layout(),{signal});
const settle=setTimeout(()=>alive&&layout(),600);document.fonts?.ready.then(()=>alive&&layout());

return function stop(){
  if(!alive)return;alive=false;ctl.abort();clearTimeout(settle);for(const f of ends)f();
  for(const [now,was] of pristine){for(const im of $$('img[data-lazy-loading-initial-min-height]',was)){im.style.minHeight=im.dataset.lazyLoadingInitialMinHeight;delete im.dataset.lazyLoadingInitialMinHeight;if(!im.getAttribute('style'))im.removeAttribute('style')}now.replaceWith(was)}
  root.classList.remove('absar-js','absar-live','absar-wait');nav0.classList.remove('ab-dark','ab-small','solid','away');toggle(false);
};
}

publicWidget.registry.AbsarWebsite=publicWidget.Widget.extend({
  selector:'#wrapwrap',
  disabledInEditableMode:true,
  start(){
    if(this.el.querySelector('.ab-nav'))this.stopAbsar=boot(this.el);
    return this._super(...arguments);
  },
  destroy(){
    this.stopAbsar?.();
    this._super(...arguments);
  },
});
export default publicWidget.registry.AbsarWebsite;
