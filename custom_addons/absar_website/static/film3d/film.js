import * as THREE from './three.module.min.js';
// The ABSAR film: a Taakad-like building drawn, raised, fitted and lit by scrolling.
// startFilm(THREE, canvas) returns {set(p, dt), resize()}; p runs 0..6 (see KEYS).
export {THREE};
export function startFilm(T,canvas,opt){
const {Vector3:V,Color,MathUtils:M}=THREE, TAU=Math.PI*2, ss=M.smoothstep, lerp=M.lerp;
const small=opt.small, rnd=(s=>()=>(s=(s*16807)%2147483647)/2147483647)(41);
const renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
let dpr=Math.min(devicePixelRatio||1,small?1.5:1.75);
const scene=new THREE.Scene(), cam=new THREE.PerspectiveCamera(40,1,.3,2600);
scene.fog=new THREE.Fog(0x252b32,120,900);

/* ---------- growth shaders: every part has a delay, one uniform per trade drives them ---------- */
const U={draw:{value:0},steel:{value:0},mep:{value:0},skin:{value:0},fit:{value:0},time:{value:0}};
const patch=(m,u,body,head='')=>{m.onBeforeCompile=s=>{s.uniforms.uT=U[u];s.uniforms.uTime=U.time;
  s.vertexShader='uniform float uT;\nattribute float aD;\n'+head+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nfloat k=smoothstep(aD,aD+.14,uT*1.14);\n'+body)};m.customProgramCacheKey=()=>u+body.length+m.type;return m};
const GROW='transformed.y*=k;transformed.xz*=step(.001,k);';
const FLY='vS=aS;transformed=mix(aC,transformed,step(.002,k))+normal*pow(1.-k,2.)*16.+vec3(0.,pow(1.-k,2.)*7.,0.);';

/* ---------- the tube: a section swept along z ---------- */
const Z0=-110,Z1=44,CY=11;
const zc=s=>lerp(Z0,Z1,s), sOf=z=>(z-Z0)/(Z1-Z0);
const drop=s=>ss(s,.70,1.02);
const sec=s=>{const e=drop(s),b=Math.sin(Math.PI*Math.min(1,e));return{y:CY-e*e*13.4-b*.6,rx:5+b*3.1+e*2.2,ry:4.6+b*1.5-e*.4}};
const at=(s,a,k=1)=>{const c=sec(s),e=drop(s),d=side(a),g=ss(e,.08,.48)*(1-ss(e,.72,.98)),h=ss(d,.7,2.3)*g;// a: 0 = ridge; the sides flare down to the ground at the entrance
  let x=Math.sin(a)*c.rx,y=Math.cos(a)*c.ry;const sx=Math.sign(M.euclideanModulo(a+Math.PI,TAU)-Math.PI)||1,full=Math.max(d,1.45);
  x=lerp(x,sx*(c.rx*Math.sin(Math.min(d,1.45))+3.4*ss(d,1,2.3)),h);y=lerp(y,lerp(y,-c.y,ss(full,1.45,2.3)),h);return new V(x*k,c.y+y*k,zc(s))};
const side=a=>Math.abs(M.euclideanModulo(a+Math.PI,TAU)-Math.PI);
const open=(s,a)=>{const e=drop(s),d=side(a),u=(e-.37)/.16,w=(d-.72)/.55;return Math.max(1-Math.hypot(Math.max(1-u,0),Math.max(1-w,0)),(d-(Math.PI-ss(e,.1,.24)*.84))*4)};// >0 inside the opening
const inOpen=(s,a)=>{const o=open(s,a);if(drop(s)>.05&&side(a)>1.95)return 2;return o<=0?0:o<.5&&side(a)<1.7&&drop(s)<.7?1:2};
const inGlass=(s,a)=>{const q=(s-.375)/.225;return Math.abs(q)<1&&Math.abs(side(a)-1.16)<.42*(1-q*q)};
const NS=small?84:120,NA=36;
{ // skin
  const P=[],N=[],C=[],D=[],G=[],gP=[],gN=[],gC=[],gD=[],S=[],gS=[];
  for(let i=0;i<NS;i++)for(let j=0;j<NA;j++){
    const s0=i/NS,s1=(i+1)/NS,a0=j/NA*TAU-Math.PI,a1=(j+1)/NA*TAU-Math.PI,sm=(s0+s1)/2,am=(a0+a1)/2;
    const cs=[[s0,a0],[s1,a0],[s1,a1],[s0,a1]];if(cs.every(c=>open(...c)>.06))continue;const m=at(sm,am);if(m.y<-1.2)continue;
    const g0=cs.some(c=>inGlass(...c)),q=[at(s0,a0),at(s1,a0),at(s1,a1),at(s0,a1)].map(v=>v.lerp(m,.022));
    const n=new V().crossVectors(q[1].clone().sub(q[0]),q[3].clone().sub(q[0])).normalize();if(n.dot(new V(Math.sin(am),Math.cos(am),0))<0)n.negate();
    const d=.8*(Math.abs(sm-.42)*1.35)+.06+rnd()*.05+(Math.PI-side(am))/Math.PI*.12;
    for(const [p,nn,c,dd,sa] of g0?[[gP,gN,gC,gD,gS],[P,N,C,D,S]]:[[P,N,C,D,S]])
    for(const k of[0,1,2,0,2,3]){p.push(...q[k]);nn.push(...n);c.push(...m);dd.push(Math.min(.86,d));sa.push(cs[k][0],Math.abs(cs[k][1]))}
  }
  const mk=(p,n,c,d,sa)=>{const g=new THREE.BufferGeometry();const A=(k,v,z)=>g.setAttribute(k,new THREE.Float32BufferAttribute(v,z));A('position',p,3);A('normal',n,3);A('aC',c,3);A('aD',d,1);A('aS',sa,2);return g};
  const H='attribute vec3 aC;attribute vec2 aS;varying vec2 vS;\n';
  // openings are cut per pixel, so their edges stay smooth
  const cut=(m,glass)=>{const f=m.onBeforeCompile;m.onBeforeCompile=q=>{f(q);q.fragmentShader='varying vec2 vS;\n'+q.fragmentShader.replace('void main() {',`void main(){
    float e=smoothstep(.70,1.02,vS.x),d=vS.y,u=(e-.37)/.16,w=(d-.72)/.55;float o=max(1.-length(max(vec2(1.-u,1.-w),0.)),(d-(3.14159-smoothstep(.1,.24,e)*.84))*4.);if(o>0.)discard;
    float q=(vS.x-.375)/.225,gl=abs(d-1.16)-.42*(1.-q*q);if(abs(q)<1.?gl<0.==${!glass}:${glass})discard;`)};const k=m.customProgramCacheKey();m.customProgramCacheKey=()=>k+'cut'+glass;return m};
  const skin=new THREE.Mesh(mk(P,N,C,D,S),cut(patch(new THREE.MeshStandardMaterial({color:0xf4f3f0,roughness:.4,metalness:.12,side:THREE.DoubleSide}),'skin',FLY,H),false));
  skin.castShadow=skin.receiveShadow=true;skin.customDepthMaterial=cut(patch(new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking,side:THREE.DoubleSide}),'skin',FLY.replaceAll('normal','vec3(0.)'),H),false);skin.frustumCulled=false;scene.add(skin);
  var glassMat=cut(patch(new THREE.MeshStandardMaterial({color:0x7f9aa6,roughness:.08,metalness:.6,transparent:true,opacity:.34,emissive:0xffc98a,emissiveIntensity:0,side:THREE.DoubleSide,depthWrite:false}),'skin',FLY,H),true);
  const gl=new THREE.Mesh(mk(gP,gN,gC,gD,gS),glassMat);gl.frustumCulled=false;scene.add(gl);
}

/* ---------- beams: one instanced box per steel member ---------- */
const UP=new V(0,1,0);
const beams=(list,mat,u,shadow=true,geo)=>{const g=geo||new THREE.BoxGeometry(1,1,1).translate(0,.5,0),d=new Float32Array(list.length);
  const m=new THREE.InstancedMesh(g,patch(mat,u,GROW),list.length),o=new THREE.Object3D(),v=new V();
  list.forEach(([a,b,w,dl,h],i)=>{v.subVectors(b,a);o.position.copy(a);const L=v.length();o.quaternion.setFromUnitVectors(UP,v.divideScalar(L||1));o.scale.set(w,L,h||w);o.updateMatrix();m.setMatrixAt(i,o.matrix);d[i]=dl});
  g.setAttribute('aD',new THREE.InstancedBufferAttribute(d,1));m.frustumCulled=false;
  if(shadow){m.castShadow=true;m.customDepthMaterial=patch(new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking}),u,GROW)}scene.add(m);return m};
const bronze=new THREE.MeshStandardMaterial({color:0x7b6550,roughness:.55,metalness:.25});
const steel=new THREE.MeshStandardMaterial({color:0x2b2724,roughness:.55,metalness:.55});
{ // ribs, purlins, lattice, columns
  const L=[],R=[],BR=[],NR=52,NQ=30;
  for(let i=0;i<=NR;i++){const s=i/NR,d=.34+s*.42;for(let j=0;j<NQ;j++){const a=j/NQ*TAU-Math.PI,b=(j+1)/NQ*TAU-Math.PI,k=inOpen(s,(a+b)/2);if(k===2)continue;const p=at(s,a,.955),q=at(s,b,.955);if(p.y<0&&q.y<0)continue;L.push([p,q,.2,d+(Math.PI-side(a))*.03])}}
  for(let j=0;j<16;j++){const a=j/16*TAU;for(let i=0;i<NR;i++){const s=i/NR,t=(i+1)/NR;if(inOpen((s+t)/2,a)===2)continue;const p=at(s,a,.96),q=at(t,a,.96);if(p.y<0||q.y<0)continue;L.push([p,q,.1,.42+s*.4])}}
  // diagrid around the side openings and across the glazing
  for(const sg of[1,-1])for(const dir of[1,-1])for(let c=0;c<34;c++)for(let k=0;k<26;k++){const f=n=>[.755+(c+dir*n)*.0125,sg*(.62+n*.075)];const [s,a]=f(k),[t,b]=f(k+1);if(inOpen((s+t)/2,(a+b)/2)!==1)continue;L.push([at(s,a,.98),at(t,b,.98),.13,.74+k*.005])}
  for(const sg of[1,-1])for(let c=-4;c<40;c++)for(let k=0;k<8;k++){const s=.13+c*.0135+k*.012,a=sg*(.72+k*.11),t=s+.012,b=sg*(.72+(k+1)*.11);if(inGlass((s+t)/2,(a+b)/2))L.push([at(s,a,.985),at(t,b,.985),.09,.8])}
  const eInv=e=>{let a=.7,b=1.02;for(let i=0;i<24;i++){const m=(a+b)/2;drop(m)<e?a=m:b=m}return a};
  for(const sg of[1,-1]){const C=[];for(let i=0;i<=16;i++)C.push([eInv(.37),2.3-i/16*1.03]);for(let i=1;i<=14;i++){const t=i/14*Math.PI/2;C.push([eInv(.37+.16*(1-Math.cos(t))),.72+.55*(1-Math.sin(t))])}for(let i=1;i<=16;i++)C.push([lerp(eInv(.53),.985,i/16),.72]);
    for(let i=0;i<C.length-1;i++){const p=at(C[i][0],sg*C[i][1]),q=at(C[i+1][0],sg*C[i+1][1]);if(p.y>-.5||q.y>-.5)L.push([p,q,.34,.72+i*.004])}
    for(const w of[1,-1])for(let i=0;i<40;i++){const f=k=>{const q=k/20-1;return at(.375+q*.225,sg*(1.16+w*.42*(1-q*q)),1.004)};L.push([f(i),f(i+1),.2,.7+i*.003])}}
  beams(L,steel,'steel');
  const zs=[-101,-82,-61,-41,-21,-1];
  for(const [i,z] of zs.entries())for(const o of[-3,0,3]){const d=.04+i*.035,s=sOf(z);const b=new V(0,3.4,z+o);BR.push([new V(0,0,z+o),b,1.5,d]);for(const x of[-1,1])R.push([b,new V(x*2.4,sec(s).y-3.9,z+o*1.12),.62,d+.08])}
  beams(BR,bronze,'steel',true,new THREE.CylinderGeometry(.5,.5,1,20).translate(0,.5,0));
  beams(R,new THREE.MeshStandardMaterial({color:0xe9e4db,roughness:.6}),'steel');
  // lift frame and stair at both ends
  const F=[];for(const x of[-2.2,2.2])for(const z of[-1.8,1.8]){F.push([new V(x,0,18+z),new V(x,12.5,18+z),.26,.5]);F.push([new V(x*1.6,0,-106+z*1.6),new V(x*1.6,7,-106+z*1.6),.36,.2])}
  for(let y=2;y<13;y+=2.1)for(const z of[-1.8,1.8])F.push([new V(-2.2,y,18+z),new V(2.2,y,18+z),.13,.55+y*.01]);
  for(let i=0;i<30;i++){const t=i/30;F.push([new V(-3.6,.4+t*7.6,38-t*22),new V(-1.2,.4+t*7.6,38-t*22),.12,.62+t*.15,.72])}
  for(const x of[-3.7,-1.1])for(const h of[0,1.1])F.push([new V(x,.3+h,38.4),new V(x,8+h,15.8),h?.09:.24,.7]);
  beams(F,steel,'steel');
}
{ // ground units under the tube
  const m=patch(new THREE.MeshStandardMaterial({color:0x8a7560,roughness:.5,metalness:.25,side:THREE.DoubleSide}),'steel',GROW),e=new THREE.MeshStandardMaterial({color:0xa08a74,roughness:.5,metalness:.2}),k=patch(new THREE.MeshStandardMaterial({color:0x15181b,roughness:.3}),'steel',GROW);
  patch(e,'steel','transformed*=k;');
  const D=(g,d)=>{g.setAttribute('aD',new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(d),1));return g};
  [-10,-30,-50,-70,-90].forEach((z,i)=>{const d=.06+i*.05;
    const c=new THREE.Mesh(D(new THREE.CylinderGeometry(2.3,2.3,1,28,1,true).translate(0,.5,0),d),m);c.scale.y=24;c.rotation.z=-Math.PI/2;c.position.set(-12,2.35,z);c.castShadow=c.receiveShadow=true;scene.add(c);
    const b=new THREE.Mesh(D(new THREE.BoxGeometry(1,1,1).translate(0,.5,0),d),m);b.scale.set(20,2.75,4.8);b.position.set(0,0,z);b.castShadow=true;scene.add(b);
    for(const x of[-1,1]){const r=new THREE.Mesh(D(new THREE.TorusGeometry(2.12,.24,10,34),d+.1),e);r.rotation.y=Math.PI/2;r.position.set(x*12,2.35,z);scene.add(r);
      const h=new THREE.Mesh(D(new THREE.CircleGeometry(2,28).translate(0,0,0),d+.05),k);h.rotation.y=x*Math.PI/2;h.position.set(x*11.2,2.35,z);scene.add(h)}
  });
}

{ // unit windows, gatehouse, barrel annex, trees, arrows, highway wall
  const W=[],T=[],G=[];for(const [i,z] of[-10,-30,-50,-70,-90].entries())for(const q of[-1,1])for(let x=-9;x<=9;x+=2.25)W.push([new V(x,.55,z+q*2.42),new V(x,2.35,z+q*2.42),.95,.24+i*.05,.08]);
  beams(W,new THREE.MeshStandardMaterial({color:0x1b1e21,roughness:.15,metalness:.5}),'steel',false);
  const white=new THREE.MeshStandardMaterial({color:0xf3f1ec,roughness:.4}),dark_=new THREE.MeshStandardMaterial({color:0x14171a,roughness:.12,metalness:.6});
  beams([[new V(30,0,24),new V(30,4.2,24),9,.62,6]],white,'steel');beams([[new V(30,1.15,24),new V(30,3.2,24),9.12,.7,5.2],[new V(30,1.15,24),new V(30,3.2,24),7.4,.7,6.12]],dark_,'steel',false);
  beams([[new V(15,2.1,-124),new V(15,2.1,-104),6.4,.5]],white,'steel',true,new THREE.CylinderGeometry(.5,.5,1,32).translate(0,.5,0));
  const cr=[],o=new THREE.Object3D();for(let i=0;i<27;i++){const row=i%3,x=[17.5,41,-27][row]+(rnd()-.5)*1.2,z=34-Math.floor(i/3)*17+rnd()*2,h=1.9+rnd()*.9;T.push([new V(x,0,z),new V(x,h,z),.13,.7+rnd()*.12]);cr.push([x,h,z,.6+rnd()*.35]);G.push([new V(x,-.02,z),new V(x,.22,z),1.7,.66,4.4])}
  beams(T,new THREE.MeshStandardMaterial({color:0x6d5a45,roughness:1}),'steel',false);beams(G,new THREE.MeshStandardMaterial({color:0xcfcac0,roughness:.9}),'steel',false);
  const cg=new THREE.IcosahedronGeometry(1,1),cd=new Float32Array(cr.length).fill(.84),cm=new THREE.InstancedMesh(cg,patch(new THREE.MeshStandardMaterial({color:0x7c8a63,roughness:1,flatShading:true}),'steel','transformed*=k;'),cr.length);
  cr.forEach(([x,y,z,q],i)=>{o.position.set(x,y+q*.5,z);o.rotation.set(rnd(),rnd()*6,0);o.scale.set(q,q*1.25,q);o.updateMatrix();cm.setMatrixAt(i,o.matrix)});cg.setAttribute('aD',new THREE.InstancedBufferAttribute(cd,1));cm.castShadow=true;cm.frustumCulled=false;scene.add(cm);
  const sh=new THREE.Shape([[-.22,0],[.22,0],[.22,2.4],[.75,2.4],[0,4],[-.75,2.4],[-.22,2.4]].map(p=>new THREE.Vector2(...p))),ag=new THREE.ShapeGeometry(sh);ag.rotateX(-Math.PI/2);const an=[];for(let z=36;z>-110;z-=17)for(const x of[-22.5,23.5,34.5])an.push([x,z]);
  const am=new THREE.InstancedMesh(ag,new THREE.MeshStandardMaterial({color:0xf4f2ec,roughness:.8}),an.length);an.forEach(([x,z],i)=>{o.position.set(x,-.02,z);o.rotation.set(0,x>30?Math.PI:0,0);o.scale.setScalar(1);o.updateMatrix();am.setMatrixAt(i,o.matrix)});am.frustumCulled=false;scene.add(am);var arrowMat=am.material;
  const wl=new THREE.Mesh(new THREE.BoxGeometry(.4,2.4,900),new THREE.MeshStandardMaterial({color:0x5a4636,roughness:.8}));wl.position.set(-34,1.1,-330);wl.castShadow=true;scene.add(wl);var wallMat=wl.material;
}

/* ---------- the drawing: gold lines ---------- */
const RES={value:new THREE.Vector2(1,1)};
const line=(pts,ds,u,color,op)=>{const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pts,3));g.setAttribute('aD',new THREE.Float32BufferAttribute(ds,1));
  const m=new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,uniforms:{px:{value:new THREE.Vector2(0,0)},res:RES,g:{value:1},uT:U[u],c:{value:new Color(color)},o:{value:op}},
  vertexShader:'attribute float aD;uniform float uT;uniform vec2 px;uniform vec2 res;varying float v;varying float f;void main(){v=uT*1.12-aD;vec4 q=modelViewMatrix*vec4(position,1.);f=1.-smoothstep(60.,230.,-q.z)*.75;gl_Position=projectionMatrix*q;gl_Position.xy+=px*2./res*gl_Position.w;}',
  fragmentShader:'uniform vec3 c;uniform float g;uniform float o;varying float v;varying float f;void main(){if(v<0.)discard;float h=exp(-v*26.);gl_FragColor=vec4(mix(mix(c,vec3(.72,.42,.1),min(h*1.5,1.)),c+vec3(1.,.9,.7)*h,g),o*mix(max(f,.55),f,g)*(.8+h*2.));\n#include <colorspace_fragment>\n}'});
  const l=new THREE.LineSegments(g,m);l.frustumCulled=false;scene.add(l);
  for(const q of[[1.1,0],[0,1.1]]){const n=m.clone();n.uniforms={...m.uniforms,px:{value:new THREE.Vector2(...q)}};const c=new THREE.LineSegments(g,n);c.frustumCulled=false;l.add(c)}return l};
let sketch,site;
{ const P=[],D=[],add=(a,b,d,e=d)=>{P.push(...a,...b);D.push(d,e)};
  const NR=64,NQ=40;
  for(let i=0;i<=NR;i++){const s=i/NR;for(let j=0;j<NQ;j++){const a=j/NQ*TAU-Math.PI,b=(j+1)/NQ*TAU-Math.PI;if(inOpen(s,(a+b)/2)===2)continue;const p=at(s,a),q=at(s,b);if(p.y<0||q.y<0)continue;const d=.12+s*.6;add(p,q,d+j/NQ*.12,d+(j+1)/NQ*.12)}}
  for(let j=0;j<20;j++){const a=j/20*TAU;for(let i=0;i<NR;i++){const s=i/NR,t=(i+1)/NR;if(inOpen((s+t)/2,a)===2)continue;const p=at(s,a),q=at(t,a);if(p.y<0||q.y<0)continue;add(p,q,.06+s*.62,.06+t*.62)}}
  for(const z of[-10,-30,-50,-70,-90])for(const x of[-12,-6,0,6,12])for(let j=0;j<24;j++){const f=k=>[x,2.35+Math.sin(k/24*TAU)*2.3,z+Math.cos(k/24*TAU)*2.3];const d=.5-(z+90)/80*-.2;add(f(j),f(j+1),d,d+.01)}
  for(const z of[-10,-30,-50,-70,-90])for(let j=0;j<6;j++){const q=j/6*TAU,y=2.35+Math.sin(q)*2.3,w=z+Math.cos(q)*2.3;add([-12,y,w],[12,y,w],.5,.6)}
  for(const z of[-101,-82,-61,-41,-21,-1])for(const o of[-2.6,2.6])for(const x of[-1,1]){add([0,0,z+o],[0,3.1,z+o],.4,.44);add([0,3.1,z+o],[x*2.5,sec(sOf(z)).y-3.9,z+o*1.25],.44,.5)}
  sketch=line(P,D,'draw',0xf0b767,.85);
  const Q=[],E=[];for(let x=-60;x<=60;x+=10){Q.push(x,.02,-130,x,.02,70);E.push(0,.25)}for(let z=-130;z<=70;z+=10){Q.push(-60,.02,z,60,.02,z);E.push(0,.25)}
  // axis marks and section heights, as on a survey drawing
  for(const z of[-110,-61,-10,44]){Q.push(16,.02,z,16,17,z);E.push(.7,.9);Q.push(15,17,z,17,17,z);E.push(.9,.92)}Q.push(16,16,-110,16,16,44);E.push(.75,1);
  site=line(Q,E,'draw',0x9aa5b0,.3);
}

/* ---------- MEP runs inside the ribs ---------- */
const pipes=[];
{ const run=(x,y,r,col,d,rough=.35,metal=.7)=>{const pts=[];for(let i=0;i<=40;i++){const s=.03+i/40*.66,c=sec(s);pts.push(new V(x+Math.sin(i*.9+x)*.04,c.y+y,zc(s)))}
    const g=new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts),120,r,r>.3?14:8);const m=new THREE.MeshStandardMaterial({color:col,roughness:rough,metalness:metal,emissive:col,emissiveIntensity:0});
    m.onBeforeCompile=s=>{s.uniforms.uT=U.mep;s.uniforms.uTime=U.time;s.vertexShader='varying float vu;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvu=uv.x;');
      s.fragmentShader='varying float vu;uniform float uT;uniform float uTime;\n'+s.fragmentShader.replace('#include <clipping_planes_fragment>',`if(vu>uT*1.3-${d.toFixed(2)})discard;`).replace('#include <emissivemap_fragment>','totalEmissiveRadiance*=.25+1.6*pow(.5+.5*sin(vu*46.-uTime*3.2),10.);totalEmissiveRadiance+=diffuse*2.5*exp(-(uT*1.3-'+d.toFixed(2)+'-vu)*40.)*step(uT,.98);')};
    const t=new THREE.Mesh(g,m);t.castShadow=true;t.frustumCulled=false;scene.add(t);pipes.push(m)};
  run(-1.35,2.6,.58,0x9ba1a6,0);run(1.35,2.6,.58,0x9ba1a6,.06);run(0,3.35,.17,0xc23a24,.12,.4,.3);run(-2.55,1.9,.15,0x3c7fb5,.16,.4,.3);run(2.55,1.9,.15,0x3c7fb5,.2,.4,.3);
  run(-2.9,1.3,.1,0xe3a961,.24,.3,.8);run(2.9,1.3,.1,0xe3a961,.28,.3,.8);run(.55,3.2,.1,0xc23a24,.18,.4,.3);
  const h=[];for(let z=-104;z<-6;z+=4)for(const x of[-1.35,1.35])h.push([new V(x,CY+3.15,z),new V(x,CY+3.9,z),.07,.1+(z+104)/98*.7]);
  beams(h,new THREE.MeshStandardMaterial({color:0x9a9a9a}),'mep',false);
}

/* ---------- fit-out: floor, timber cores, light lines ---------- */
const glow=[];let ledMat;
{ const G=(m,u='fit',b='transformed.y*=k;transformed*=step(.001,k);')=>patch(m,u,b),D=(g,d)=>{g.setAttribute('aD',new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(d),1));return g};
  const carpet=(()=>{const c=document.createElement('canvas');c.width=128;c.height=512;const x=c.getContext('2d');x.fillStyle='#8d877f';x.fillRect(0,0,128,512);x.fillStyle='#3d424b';x.beginPath();x.moveTo(0,0);for(let y=0;y<=512;y+=4)x.lineTo(46+Math.sin(y/512*18)*26,y);x.lineTo(0,512);x.fill();for(let i=0;i<900;i++){x.fillStyle=`rgba(${rnd()>.5?'30,30,34':'140,130,118'},${rnd()*.2})`;x.fillRect(rnd()*128,rnd()*512,4+rnd()*10,1+rnd()*1.5)}const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(1,1);t.colorSpace=THREE.SRGBColorSpace;return t})();
  const fl=new THREE.Mesh(D(new THREE.BoxGeometry(8.2,.3,102),0),G(new THREE.MeshStandardMaterial({map:carpet,roughness:.95})));fl.position.set(0,CY-2.45,-58);fl.receiveShadow=true;scene.add(fl);
  const wood=(()=>{const c=document.createElement('canvas');c.width=c.height=256;const x=c.getContext('2d');x.fillStyle='#bd9468';x.fillRect(0,0,256,256);for(let i=0;i<256;i++){x.fillStyle=`rgba(${rnd()>.5?'96,56,26':'224,176,124'},${rnd()*.16})`;x.fillRect(i,0,1,256)}x.fillStyle='rgba(50,28,12,.55)';x.fillRect(0,0,2,256);x.fillRect(128,0,1,256);const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.colorSpace=THREE.SRGBColorSpace;return t})();
  const wm=G(new THREE.MeshStandardMaterial({map:wood,roughness:.6}));wood.repeat.set(.22,.22);
  const bandM=G(new THREE.MeshStandardMaterial({color:0x17191b,roughness:.4}));const core=(z,len,x,w,d)=>{const s=new THREE.Shape(),r=w*.48,h=len/2,a=w/2;s.moveTo(-a+r,-h);s.lineTo(a-r,-h);s.absarc(a-r,-h+r,r,-Math.PI/2,0);s.lineTo(a,h-r);s.absarc(a-r,h-r,r,0,Math.PI/2);s.lineTo(-a+r,h);s.absarc(-a+r,h-r,r,Math.PI/2,Math.PI);s.lineTo(-a,-h+r);s.absarc(-a+r,-h+r,r,Math.PI,Math.PI*1.5);
    const g=new THREE.ExtrudeGeometry(s,{depth:4.1,bevelEnabled:false,curveSegments:12});g.rotateX(-Math.PI/2);const m=new THREE.Mesh(D(g,d),wm);m.position.set(x,CY-2.3,z);m.castShadow=m.receiveShadow=true;scene.add(m);const b=g.clone();b.scale(1.03,.085,1.01);const k=new THREE.Mesh(D(b,d+.1),bandM);k.position.set(x,CY+1.15,z);scene.add(k)};
  core(-74,16,2.3,2.7,.1);core(-46,20,-2.3,2.7,.22);core(-18,12,2.3,2.7,.34);
  const strip=[];for(let i=0;i<34;i++){const s=.03+i*.0205;for(const a of[-.62,.1,.72]){const x=a*3.6,X=x+(i%2?.9:-.7);strip.push([new V(x,CY+1.9-.052*x*x,zc(s)),new V(X,CY+1.9-.052*X*X,zc(s+.026)),.08,.6+i*.008])}}
  ledMat=new THREE.MeshStandardMaterial({color:0xfff1da,emissive:0xffe6bd,emissiveIntensity:1.6});beams(strip,ledMat,'fit',false);
  for(const [x,z] of[[1.9,-86],[-1.8,-58],[2,-29]])for(let i=-1;i<2;i++){const b=new THREE.Mesh(D(new THREE.SphereGeometry(.15,16,12),.7),patch(ledMat.clone(),'fit','transformed*=k;'));b.position.set(x+i*.7,CY+.75-Math.abs(i)*.2,z-.3);scene.add(b);glow.push(b.material)}
  for(let i=0;i<9;i++){const r=new THREE.Mesh(D(new THREE.TorusGeometry(1.25,.055,8,44),.5+i*.03),patch(ledMat.clone(),'fit','transformed*=k;'));r.rotation.x=Math.PI/2;r.position.set(i%2?-1.1:1.1,CY+1.55,-98+i*11);scene.add(r);glow.push(r.material)}
  { const g=new THREE.PlaneGeometry(7.6,100,16,100);g.rotateX(Math.PI/2);const q=g.attributes.position,d=new Float32Array(q.count);for(let i=0;i<q.count;i++){const x=q.getX(i);q.setY(i,-.052*x*x);d[i]=.36+(q.getZ(i)+50)/100*.3}g.computeVertexNormals();g.setAttribute('aD',new THREE.BufferAttribute(d,1));
    const m=new THREE.Mesh(g,patch(new THREE.MeshStandardMaterial({color:0xe9e5de,roughness:.9,side:THREE.DoubleSide}),'fit','transformed.y+=(1.-k)*1.2;transformed.x*=k;'));m.position.set(0,CY+1.95,-58);m.frustumCulled=false;scene.add(m)}
  { const S=[],Q=[],K=[];for(const z of[-93,-60,-31])for(const q of[-1,1])for(let i=0;i<4;i++)S.push([new V(q*(3.55-i*.02),CY-2.3,z+i*.75),new V(q*(3.1-i*.02),CY+1.4,z+i*.75),.1,.4]);beams(S,new THREE.MeshStandardMaterial({color:0x141618,roughness:.5}),'fit');
    for(const [x,z] of[[1.9,-86],[-1.8,-58],[2,-29]]){Q.push([new V(x,CY-2.3,z),new V(x,CY-1.55,z),2.7,.5,.9]);K.push([new V(x,CY-1.55,z),new V(x,CY-1.18,z),2.8,.56,.55])}beams(Q,new THREE.MeshStandardMaterial({color:0xf6f4f0,roughness:.3}),'fit');beams(K,new THREE.MeshStandardMaterial({color:0x9b9a98,roughness:.25}),'fit')}
  const seat=G(new THREE.MeshStandardMaterial({color:0x9c7f63,roughness:.85})),top=G(new THREE.MeshStandardMaterial({color:0xf3f0ea,roughness:.35}));
  for(let i=0;i<9;i++){const z=-96+i*10.6,x=i%2?2.6:-2.7;const a=new THREE.Mesh(D(new THREE.CylinderGeometry(.62,.5,.75,18),.55),seat);a.position.set(x,CY-1.95,z);scene.add(a);const t=new THREE.Mesh(D(new THREE.CylinderGeometry(.55,.55,.07,24),.6),top);t.position.set(x*.92,CY-1.35,z+1.7);scene.add(t);const l=new THREE.Mesh(D(new THREE.CylinderGeometry(.05,.05,.9,6),.6),steel);l.position.set(x*.92,CY-1.8,z+1.7);scene.add(l)}
}
const inner=[-92,-66,-40,-14].map(z=>{const l=new THREE.PointLight(0xffdcae,0,46,1.35);l.position.set(0,CY+.9,z);scene.add(l);return l});

/* ---------- the place: plots, road, city, lamps ---------- */
const groundMat=new THREE.MeshStandardMaterial({color:0xb79b76,roughness:1}),ground=new THREE.Mesh(new THREE.PlaneGeometry(3200,3200),groundMat);ground.rotation.x=-Math.PI/2;ground.position.y=-.12;ground.receiveShadow=true;scene.add(ground);
const slab=(x,z,w,l,c,y)=>{const m=new THREE.Mesh(new THREE.PlaneGeometry(w,l),new THREE.MeshStandardMaterial({color:c,roughness:.95}));m.rotation.x=-Math.PI/2;m.position.set(x,y,z);m.receiveShadow=true;scene.add(m);return m.material};
const worldMats=[groundMat,slab(6,-30,72,200,0x5c5b5b,-.06),slab(-46,-200,22,1200,0x36383b,-.04),slab(-74,-200,18,1200,0x36383b,-.04)];
const marks=[];for(let z=-600;z<160;z+=9)for(const x of[-49.6,-42.4,-74])marks.push([new V(x,0,z),new V(x,0,z+3.4),.18,0,.02]);
for(let z=-96;z<20;z+=5.2){marks.push([new V(20,0,z),new V(27,0,z),.02,0,.16]);marks.push([new V(31,0,z),new V(38,0,z),.02,0,.16])}
const markMat=new THREE.MeshStandardMaterial({color:0xf2efe8,roughness:.8});const zero={value:1};U.on=zero;beams(marks,markMat,'on',false);worldMats.push(markMat,arrowMat,wallMat);
let cityMat;
{ const c=document.createElement('canvas');c.width=c.height=128;const x=c.getContext('2d');x.fillStyle='#000';x.fillRect(0,0,128,128);for(let i=0;i<6;i++)for(let j=0;j<5;j++)if(rnd()>.62){x.fillStyle=['#ffcf8a','#ffb45e','#fff0d2'][rnd()*3|0];x.fillRect(8+i*20,12+j*24,9,12)}
  const em=new THREE.CanvasTexture(c);em.colorSpace=THREE.SRGBColorSpace;const c2=document.createElement('canvas');c2.width=c2.height=128;const y=c2.getContext('2d');y.fillStyle='#fff';y.fillRect(0,0,128,128);y.fillStyle='#ab9c88';for(let i=0;i<6;i++)for(let j=0;j<5;j++)y.fillRect(8+i*20,12+j*24,9,12);const map=new THREE.CanvasTexture(c2);map.colorSpace=THREE.SRGBColorSpace;
  cityMat=new THREE.MeshStandardMaterial({color:0xd6b98f,roughness:.95,map,emissive:0xffffff,emissiveMap:em,emissiveIntensity:0});const roof=new THREE.MeshStandardMaterial({color:0xc4aa86,roughness:1});worldMats.push(roof,cityMat);
  const n=small?420:820,m=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1).translate(0,.5,0),[cityMat,cityMat,roof,roof,cityMat,cityMat],n),o=new THREE.Object3D(),q=new Color();
  for(let i=0;i<n;i++){const far=i/n,left=rnd()<.24;const X=left?-150-rnd()*600:62+Math.pow(rnd(),1.4)*620,Z=70-rnd()*(left?900:820);o.position.set(Math.round(X/15)*15+rnd()*3,0,Math.round(Z/14)*14+rnd()*2);o.scale.set(8+rnd()*6,5+rnd()*7+(rnd()>.985&&X>170?16:0),8+rnd()*5);o.updateMatrix();m.setMatrixAt(i,o.matrix);m.setColorAt(i,q.setHSL(.085+rnd()*.03,.28+rnd()*.2,.62+rnd()*.22))}
  m.castShadow=m.receiveShadow=true;m.frustumCulled=false;scene.add(m)}
const dot=(()=>{const c=document.createElement('canvas');c.width=c.height=64;const x=c.getContext('2d'),g=x.createRadialGradient(32,32,0,32,32,32);g.addColorStop(0,'#fff');g.addColorStop(.18,'rgba(255,255,255,.75)');g.addColorStop(.5,'rgba(255,255,255,.12)');g.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=g;x.fillRect(0,0,64,64);return new THREE.CanvasTexture(c)})();
const pts=(arr,cols,size)=>{const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(arr,3));g.setAttribute('color',new THREE.Float32BufferAttribute(cols,3));const m=new THREE.PointsMaterial({map:dot,size,vertexColors:true,transparent:true,opacity:0,depthWrite:false,blending:THREE.AdditiveBlending,fog:false});const p=new THREE.Points(g,m);p.frustumCulled=false;scene.add(p);return m};
const A=[],B=[];for(let i=0;i<2600;i++){const r=220+Math.pow(rnd(),.7)*1500,t=rnd()*TAU;A.push(Math.cos(t)*r+80,5+rnd()*7,Math.sin(t)*r-100);const q=new Color().setHSL(.06+rnd()*.06,rnd()>.8?.1:.9,.45+rnd()*.25);B.push(q.r,q.g,q.b)}
const cityPts=pts(A,B,11);
const post=[],PA=[],PB=[];for(let z=-112;z<60;z+=19)for(const x of[-29.5,-17.5,28.5,44]){post.push([new V(x,0,z),new V(x,9.5,z),.16,.0]);PA.push(x,9.6,z);PB.push(1,.95,.86)}
for(let z=-600;z<160;z+=26){post.push([new V(-59,0,z),new V(-59,11,z),.2,0]);PA.push(-59,11.2,z);PB.push(1,.62,.26)}
beams(post,new THREE.MeshStandardMaterial({color:0xbfc0c0,roughness:.5,metalness:.5}),'steel',false);const lampPts=pts(PA,PB,7.5);
// traffic
const TN=small?36:70,cars=[];const carM=new THREE.InstancedMesh(new THREE.BoxGeometry(1.9,1.3,4.4).translate(0,.75,0),new THREE.MeshStandardMaterial({roughness:.35,metalness:.4}),TN);
const tailP=new Float32Array(TN*6),tailC=new Float32Array(TN*6);for(let i=0;i<TN;i++){const near=rnd()>.4;cars.push({x:near?-52+Math.floor(rnd()*4)*3.6:-79+Math.floor(rnd()*3)*4,z:-560+rnd()*700,v:(near?-1:1)*(11+rnd()*8),near});carM.setColorAt(i,new Color([0xf4f3f0,0x23262a,0xb8babd,0x7a6f64][rnd()*4|0]));const c=near?[1,.12,.06]:[1,.95,.82];tailC.set([...c,...c],i*6)}
carM.frustumCulled=false;carM.castShadow=true;scene.add(carM);const tg=new THREE.BufferGeometry();tg.setAttribute('position',new THREE.BufferAttribute(tailP,3));tg.setAttribute('color',new THREE.BufferAttribute(tailC,3));const tailM=new THREE.PointsMaterial({map:dot,size:3.2,vertexColors:true,transparent:true,opacity:0,depthWrite:false,blending:THREE.AdditiveBlending});const tp=new THREE.Points(tg,tailM);tp.frustumCulled=false;scene.add(tp);
// tower crane
const crane=new THREE.Group();{const L=[],b=(x,y,z,X,Y,Z,w=.16)=>L.push([new V(x,y,z),new V(X,Y,Z),w,0]);
  for(let y=0;y<44;y+=2.6){for(const [x,z] of[[-1,-1],[1,-1],[1,1],[-1,1]]){b(x,y,z,x,y+2.6,z);const nx=-z,nz=x;b(x,y,z,nx,y+2.6,nz,.09)}}
  const J=[];for(let x=-14;x<46;x+=2.4){const h=x<0?1.5:1.9;for(const z of[-.8,.8]){J.push([new V(x,46,z),new V(x+2.4,46,z),.15,0]);J.push([new V(x,46,z),new V(x+1.2,46+h,0),.09,0]);J.push([new V(x+1.2,46+h,0),new V(x+2.4,46,z),.09,0])}J.push([new V(x+1.2,46+h,0),new V(Math.min(46,x+3.6),46+h,0),.13,0])}
  J.push([new V(0,44,0),new V(0,54,0),.5,0],[new V(0,54,0),new V(30,47.9,0),.07,0],[new V(0,54,0),new V(-12,47.5,0),.07,0],[new V(-13,43.6,0),new V(-10,43.6,0),2.4,0]);
  const cm=new THREE.MeshStandardMaterial({color:0xe3a961,roughness:.5,metalness:.3});const m1=beams(L,cm,'on'),m2=beams(J,cm,'on');crane.add(m1);var jib=new THREE.Group();jib.add(m2);crane.add(jib);
  var hook=new THREE.Group();const rope=new THREE.Mesh(new THREE.BoxGeometry(.08,1,.08).translate(0,-.5,0),new THREE.MeshStandardMaterial({color:0x222222}));rope.scale.y=24;const load=new THREE.Mesh(new THREE.BoxGeometry(5,.25,3),new THREE.MeshStandardMaterial({color:0xf0ece6}));load.position.y=-24;hook.add(rope,load);hook.position.set(24,46,0);jib.add(hook);crane.position.set(24,0,-24);scene.add(crane)}

/* ---------- sky and light ---------- */
const skyU={a:{value:new Color()},b:{value:new Color()},c:{value:new Color()}};
const sky=new THREE.Mesh(new THREE.SphereGeometry(1900,32,20),new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,fog:false,uniforms:skyU,vertexShader:'varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'varying vec3 p;uniform vec3 a,b,c;void main(){float h=max(p.y,0.);vec3 q=mix(c,b,smoothstep(0.,.13,h));q=mix(q,a,smoothstep(.08,.55,h));gl_FragColor=vec4(q,1.);\n#include <colorspace_fragment>\n}'}));scene.add(sky);
const hemi=new THREE.HemisphereLight(0xffffff,0x806a50,1),sun=new THREE.DirectionalLight(0xffffff,1);sun.castShadow=true;sun.shadow.mapSize.set(small?1024:2048,small?1024:2048);Object.assign(sun.shadow.camera,{left:-95,right:95,top:80,bottom:-80,near:10,far:420});sun.shadow.bias=-.0006;sun.shadow.normalBias=.12;scene.add(hemi,sun,sun.target);sun.target.position.set(0,0,-34);
const flood=[[-30,9,30],[-30,9,-14],[-30,9,-58],[-30,9,-100]].map(p=>{const l=new THREE.PointLight(0xe8f1ff,0,70,1.5);l.position.set(...p);scene.add(l);return l});

/* ---------- keyframes ---------- */
// cam, look, fov, off (how far the subject moves aside for the words)
const NIGHT={c:[-56.49,31.76,39],t:[-13.7,17.48,-.55],f:40.07};
const KEYS=[
 [0,   [-40,8,56],[0,8.6,8],41,1.35],
 [.55, [-42,17,48],[0,8,-8],38,1.2],
 [1.05,[-30,16,26],[0,9,-16],40,1],
 [1.55,[-46,26,18],[0,8,-26],40,1],
 [2.05,[-52,15,-6],[0,9,-34],40,1],
 [2.6, [-13,16.5,-14],[0,11.8,-40],46,.8],
 [3.05,[-9.5,16,-46],[0,12,-68],50,.7],
 [3.32,[-9,13.5,-122],[0,11.2,-96],50,.4],
 [3.52,[-.4,11.4,-108],[0,11.1,-80],60,.35],
 [4.05,[-1.5,11.1,-86],[-1.2,10.9,-52],66,.3],
 [4.45,[1.3,11.1,-55],[1,10.8,-20],64,.3],
 [4.72,[.2,11.6,-6],[0,9.4,30],60,.2],
 [4.9, [-4,17,52],[-2,11,20],52,.1],
 [5.12,[-34,30,66],[-5,12,2],44,0],
 [5.45,NIGHT.c,NIGHT.t,NIGHT.f,0],[6.2,NIGHT.c,NIGHT.t,NIGHT.f,0]];
const camAt=(p,k)=>{let i=0;while(i<k.length-2&&p>k[i+1][0])i++;const a=k[i],b=k[i+1],z=k[Math.max(0,i-1)],d=k[Math.min(k.length-1,i+2)],h=b[0]-a[0],t=M.clamp((p-a[0])/h,0,1);
  const f=(q0,q1,q2,q3)=>{const m1=i?(q2-q0)/(b[0]-z[0])*h:0,m2=i<k.length-2?(q3-q1)/(d[0]-a[0])*h:0,T=t*t,C=T*t;return(2*C-3*T+1)*q1+(C-2*T+t)*m1+(3*T-2*C)*q2+(C-T)*m2};
  return{c:[0,1,2].map(n=>f(z[1][n],a[1][n],b[1][n],d[1][n])),t:[0,1,2].map(n=>f(z[2][n],a[2][n],b[2][n],d[2][n])),f:lerp(a[3],b[3],ss(t,0,1)),o:lerp(a[4],b[4],ss(t,0,1))}};
const DAYC=[-.97,38.96,97.09],DAYT=[-4.95,13.11,21.48];
const KEYS_DAY=[
 [0,   [-50,13,64],[1,8.6,-2],37,1.55],
 [1.0, [-34,16,44],[0,8.6,-6],38,1.05],
 ...KEYS.filter(k=>k[0]>1.2&&k[0]<4.8),
 [4.92,[7,17,60],[1,10,24],46,0],[5.16,[7,31,86],[-1.5,11.5,26],38,0],
 [5.45,DAYC,DAYT,34.05,0],[6.2,DAYC,DAYT,34.05,0]];
const LIGHT_DAY=[
 [0,  '#5f9fda','#a9cfec','#eef1f2','#fffaf2',3.3,1.8,1,1],[.42,'#6fa6d8','#b5d3ea','#eef1f2','#fffaf2',3.2,1.75,1,1],
 [.95,'#ffffff','#ffffff','#ffffff','#fffaf2',2.6,1.7,1,0],[1.08,'#ffffff','#ffffff','#ffffff','#fffaf2',2.6,1.7,1,0],
 [1.6,'#6fa6d8','#b5d3ea','#eef1f2','#fffaf2',3.2,1.75,1,1],[3.2,'#5f9ad2','#aacde8','#eef1f2','#fffaf2',3.4,1.8,1,1],
 [4.3,'#6aa1d4','#b6d2e6','#f3efe8','#fffaf2',3.2,1.8,1,1],[5.3,'#7ea9cf','#c6d6e2','#e9e6e0','#fffaf2',3.1,1.9,1,1],[6.2,'#7ea9cf','#c6d6e2','#e9e6e0','#fffaf2',3.1,1.9,1,1]].map(r=>r.map(x=>typeof x==='string'?new Color(x):x));
const LIGHT=[// p, sky top, mid, horizon, sun colour, sun, hemi, exposure, world visibility
 [0,  '#1a1f25','#252b32','#3a424b','#9db0c8',.5,.9,1,.24],
 [.9, '#1a2027','#2b3138','#6a5743','#c9b69a',.6,.9,1,.24],
 [1.5,'#34506b','#a58d7c','#e6b983','#ffd3a0',3.1,1.0,1,1],
 [2.3,'#3f6e9b','#8fb0c6','#e9d7b6','#fff0da',3.7,1.5,1,1],
 [3.2,'#416788','#b9a898','#f0c68c','#ffd09a',3.4,1.1,1,1],
 [4.1,'#33475f','#c4794f','#f0a45c','#ffb273',2.6,.75,1.05,1],
 [4.75,'#141a26','#433a48','#a35f3c','#8ea2d0',.5,.32,1.1,.8],
 [5.3,'#07090d','#11110f','#3a2413','#93a7d4',.22,.16,1.15,.62],[6.2,'#07090d','#11110f','#3a2413','#93a7d4',.22,.16,1.15,.62]].map(r=>r.map(x=>typeof x==='string'?new Color(x):x));
const base=worldMats.map(m=>m.color.clone()),sunny=base.map((c,i)=>i>0&&i<4?new Color(i===1?0x9b9995:0x7c7c7b):i===0?new Color(0xd2bd9f):i===7?new Color(0xddd5c8):i===8?new Color(0xe9e2d6):c),dark=new Color('#39424c'),tmp=new Color();
let W=1,H=1,side_=1,photo=16/9,last=-1;
const resize=()=>{W=canvas.clientWidth||1;H=canvas.clientHeight||1;renderer.setPixelRatio(dpr);renderer.setSize(W,H,false);RES.value.set(W,H);last=-1};resize();
const v=new V();
let mode=null;const white=new Color('#ffffff');
const setMode=day=>{mode=day;renderer.toneMapping=day?THREE.NeutralToneMapping:THREE.ACESFilmicToneMapping;
  for(const [l,c] of[[sketch,day?0x252b32:0xf0b767],[site,day?0x74573a:0x9aa5b0]]){l.material.uniforms.c.value.set(c);l.material.uniforms.g.value=day?0:1;for(const q of[l,...l.children]){q.material.blending=day?THREE.NormalBlending:THREE.AdditiveBlending;q.material.needsUpdate=true}}
  scene.traverse(o=>{if(o.material)for(const m of[].concat(o.material))m.needsUpdate=true})};
// free: {steel,mep,skin,fit,draw,blank,inside,c,t,f} lets a page hold the model itself instead of the scroll film
const set=(p,time,rtl,intro=1,day=false,free=null)=>{if(mode!==day)setMode(day);const LT=day?LIGHT_DAY:LIGHT;
  U.time.value=time;U.draw.value=day?1:Math.max(ss(intro,0,1),ss(p,0,.5));
  const whole=day?Math.min(intro,1):0;U.steel.value=Math.max(ss(p,1.12,2.35),ss(whole,0,.62)*(1-ss(p,.5,.98)));U.mep.value=ss(p,2.3,3.05);U.skin.value=Math.max(ss(p,3.0,4.0),ss(whole,.3,1)*(1-ss(p,.08,.72)));U.fit.value=Math.max(ss(p,3.05,3.85),ss(whole,.3,.8)*(1-ss(p,.3,.8)));
  sketch.material.uniforms.o.value=(day?.9*Math.max(ss(p,.2,.65),.75*(1-ss(whole,.35,.95))):.55)*(1-ss(p,1.5,2.5));site.material.uniforms.o.value=(day?.3*ss(p,.5,.9):.34)*(1-ss(p,1.1,1.5));sketch.visible=p<2.5;site.visible=p<1.5;
  if(free){for(const k of['steel','mep','skin','fit'])U[k].value=free[k];sketch.material.uniforms.o.value=.9*free.draw;sketch.visible=free.draw>.01;site.material.uniforms.o.value=.3*free.draw;site.visible=sketch.visible}
  const n=day?0:ss(p,4.35,5.2);
  let i=0;while(i<LT.length-2&&p>LT[i+1][0])i++;const a=LT[i],b=LT[i+1],t=ss(p,a[0],b[0]);
  skyU.a.value.copy(a[1]).lerp(b[1],t);skyU.b.value.copy(a[2]).lerp(b[2],t);skyU.c.value.copy(a[3]).lerp(b[3],t);if(free)for(const k of['a','b','c'])skyU[k].value.lerp(white,free.blank);scene.fog.color.copy(skyU.c.value);
  sun.color.copy(a[4]).lerp(b[4],t);sun.intensity=lerp(a[5],b[5],t);hemi.intensity=lerp(a[6],b[6],t)+ss(p,3.45,3.7)*(1-ss(p,4.55,4.8))*1.5;hemi.groundColor.set(day?0xd8d0c4:0x806a50);hemi.color.copy(skyU.b.value).lerp(tmp.set('#ffffff'),.45);renderer.toneMappingExposure=lerp(a[7],b[7],t);
  const w=lerp(a[8],b[8],t)*(free?1-free.blank:1);if(free)hemi.intensity+=free.inside*1.5;worldMats.forEach((m,j)=>m.color.copy(day?white:dark).lerp((day?sunny:base)[j],w));
  const mist=free?1-free.blank:Math.max(ss(p,1.08,1.75),1-ss(p,.45,.95));if(day){scene.fog.near=lerp(1,170,mist);scene.fog.far=lerp(2,1500,mist*mist)}else{scene.fog.near=lerp(90,160,w);scene.fog.far=lerp(330,1150,w)}
  const az=day?lerp(-.95,-.45,ss(p,1.2,4.4)):lerp(-2.5,-.75,ss(p,1.2,4.4));sun.position.set(Math.cos(az)*-120,lerp(day?74:46,day?104:84,Math.sin(Math.PI*ss(p,1.2,4.6)))+n*40,-34+Math.sin(az)*-120);
  cityMat.emissiveIntensity=n*.95;cityPts.opacity=n*.95;lampPts.opacity=n;tailM.opacity=n;glassMat.emissiveIntensity=n*.16+ss(p,3.9,4.4)*.05;
  flood.forEach(l=>l.intensity=n*430);inner.forEach(l=>l.color.set(day?0xfff6ea:0xffdcae));inner.forEach(l=>l.intensity=(day?.55:1)*(free?free.inside:ss(p,3.3,3.9))*lerp(75,70,n));ledMat.emissiveIntensity=2.2;glow.forEach(m=>m.emissiveIntensity=2.2);pipes.forEach(m=>m.emissiveIntensity=free?.8*free.mep*(1-free.skin):.8*ss(p,2.4,2.8)*(1-ss(p,3.4,3.9)));
  const cr=ss(p,1.15,1.5)*(1-ss(p,3.5,4.2));crane.visible=cr>.01;crane.scale.setScalar(1);crane.position.y=(cr-1)*62;jib.rotation.y=2.5+Math.sin(p*3.1)*.8+Math.sin(time*.12)*.05;hook.position.x=22+Math.sin(p*5)*9;
  carM.visible=w>.4;lampPts.visible=cityPts.visible=tailM.visible=!day;for(let j=0;j<TN;j++){const c=cars[j],z=M.euclideanModulo(c.z+time*c.v+560,700)-560;v.set(c.x,0,z);M4.makeTranslation(c.x,0,z);carM.setMatrixAt(j,M4);const d=c.near?2.3:2.3;tailP.set([c.x-.7,.9,z+d,c.x+.7,.9,z+d],j*6)}carM.instanceMatrix.needsUpdate=true;tg.attributes.position.needsUpdate=true;
  const k=free?{c:free.c,t:free.t,f:free.f,o:0}:camAt(p,day?KEYS_DAY:KEYS),asp=W/H,hold=free?0:1-ss(p,.2,.8);
  cam.position.set(k.c[0]+Math.sin(time*.16)*2.2*hold,k.c[1]+Math.sin(time*.21)*.8*hold,k.c[2]);cam.lookAt(...k.t);
  // the last shot must fall exactly on the photograph, which is cropped like object-fit: cover
  const tan=Math.tan(M.degToRad(k.f/2)),wide=asp>photo?photo/asp:1,tall=asp<1?1.38:1,mixv=ss(p,4.9,5.4);
  cam.fov=M.radToDeg(2*Math.atan(tan*lerp(tall,wide,mixv)));cam.aspect=asp;
  const s=rtl?-1:1;if(free)cam.clearViewOffset();else if(asp<1)cam.setViewOffset(W,H,0,H*.17*(1-mixv),W,H);else cam.setViewOffset(W,H,-W*.17*k.o*s,0,W,H);
  cam.updateProjectionMatrix();sky.position.copy(cam.position);renderer.render(scene,cam)};
const M4=new THREE.Matrix4();
return{set,resize,lower(){if(dpr>1){dpr=1;resize()}else if(renderer.shadowMap.enabled){renderer.shadowMap.autoUpdate=false}},cam,renderer};
}
