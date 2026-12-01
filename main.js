import Globe from 'globe.gl';
import * as THREE from 'three';

const $=s=>document.querySelector(s);
const CATS=[['all','Όλα'],['brk','Έκτακτα'],['geo','Γεωπολιτική'],['economy','Οικονομία'],['tech','Τεχνολογία'],['world','Κόσμος']];
const state={items:[],cat:'all',q:'',sel:null,hot:null,lastFetch:null,refreshMs:120000,ok:true,seen:new Set(),firstLoad:true,auto:true,srcCount:0};
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmtT=t=>{const d=new Date(t);const p=n=>String(n).padStart(2,'0');return `${p(d.getDate())}/${p(d.getMonth()+1)} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`};
const fmtUTC=t=>new Date(t).toISOString().replace('T',' ').slice(0,19)+' UTC';
const rel=t=>{const s=Math.max(0,(Date.now()-t)/1000);if(s<60)return 'τώρα';if(s<3600)return Math.floor(s/60)+'′ πριν';if(s<86400)return Math.floor(s/3600)+'ω πριν';return Math.floor(s/86400)+'μ πριν'};
const isBrk=i=>i.brk||(Date.now()-i.t<45*60e3&&!i.quake)||(i.quake&&i.mag>=6);
const matches=i=>{
  if(state.cat==='brk'){if(!isBrk(i))return false}else if(state.cat!=='all'&&!i.cats.includes(state.cat))return false;
  if(state.q){const q=state.q.toLowerCase();if(!(i.title+' '+i.summary+' '+i.source+' '+(i.loc?i.loc.name:'')).toLowerCase().includes(q))return false}
  return true;
};
const filtered=()=>state.items.filter(matches);

// ---------- globe ----------
const el=$('#globe');
const sunVec=new THREE.Vector2();
function sunPos(){
  const d=new Date(),utc=d.getUTCHours()+d.getUTCMinutes()/60+d.getUTCSeconds()/3600;
  const N=Math.floor((d-Date.UTC(d.getUTCFullYear(),0,0))/864e5);
  const B=2*Math.PI*(N-81)/364,eot=9.87*Math.sin(2*B)-7.53*Math.cos(B)-1.5*Math.sin(B);
  const decl=23.44*Math.sin(2*Math.PI*(N+284)/365);
  return [((12-utc)*15+eot/4+540)%360-180,decl];
}
const loader=new THREE.TextureLoader();
const mat=new THREE.ShaderMaterial({
  uniforms:{dayTexture:{value:loader.load('/img/earth-blue-marble.jpg')},nightTexture:{value:loader.load('/img/earth-night.jpg')},sunPosition:{value:sunVec},globeRotation:{value:new THREE.Vector2()}},
  vertexShader:`varying vec3 vNormal;varying vec2 vUv;void main(){vNormal=normalize(normalMatrix*normal);vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
  fragmentShader:`#define PI 3.141592653589793
uniform sampler2D dayTexture;uniform sampler2D nightTexture;uniform vec2 sunPosition;uniform vec2 globeRotation;varying vec3 vNormal;varying vec2 vUv;
float toRad(in float a){return a*PI/180.0;}
vec3 P2C(in vec2 c){float theta=toRad(90.0-c.x);float phi=toRad(90.0-c.y);return vec3(sin(phi)*cos(theta),cos(phi),sin(phi)*sin(theta));}
void main(){float invLon=toRad(globeRotation.x);float invLat=-toRad(globeRotation.y);
mat3 rotX=mat3(1.,0.,0.,0.,cos(invLat),-sin(invLat),0.,sin(invLat),cos(invLat));
mat3 rotY=mat3(cos(invLon),0.,sin(invLon),0.,1.,0.,-sin(invLon),0.,cos(invLon));
vec3 sd=rotX*rotY*P2C(sunPosition);float it=dot(normalize(vNormal),normalize(sd));
vec4 day=texture2D(dayTexture,vUv);vec4 night=texture2D(nightTexture,vUv);
float b=smoothstep(-0.12,0.12,it);
vec4 col=mix(night*1.25,day*1.08,b);
float tw=exp(-pow(it/0.09,2.0))*0.22;col.rgb+=vec3(1.0,0.45,0.2)*tw;
gl_FragColor=vec4(col.rgb,1.0);}`
});
const world=Globe()(el)
  .globeMaterial(mat)
  .bumpImageUrl('/img/earth-topology.png')
  .backgroundImageUrl('/img/night-sky.png')
  .atmosphereColor('#4fc3ff').atmosphereAltitude(0.2)
  .pointLat('lat').pointLng('lng').pointAltitude(d=>0.008+Math.min(d.n,8)*0.002).pointRadius(d=>0.16+Math.min(d.n,10)*0.03).pointColor(d=>d.color).pointResolution(10)
  .pointLabel(d=>`<div style="font:12px system-ui;padding:6px 9px;background:rgba(6,12,24,.92);border:1px solid ${d.color};border-radius:8px;color:#eaffff"><b>${esc(d.name)}</b><br>${d.n} ${d.n===1?'είδηση':'ειδήσεις'}</div>`)
  .onPointClick(d=>openHot(d.key,true))
  .ringLat('lat').ringLng('lng').ringColor(d=>t=>{const c=new THREE.Color(d.color);return `rgba(${Math.round(c.r*255)},${Math.round(c.g*255)},${Math.round(c.b*255)},${(1-t)*0.9})`})
  .ringMaxRadius(d=>d.big?7:3.2+Math.min(d.n,6)*0.4).ringPropagationSpeed(d=>d.big?3:1.6).ringRepeatPeriod(d=>d.big?700:1300)
  .labelLat('lat').labelLng('lng').labelText('name').labelSize(0.55).labelDotRadius(0).labelColor(()=>'rgba(200,240,255,.85)').labelAltitude(0.03).labelResolution(2)
  .onLabelClick(d=>openHot(d.key,true));
const ctl=world.controls();ctl.autoRotate=true;ctl.autoRotateSpeed=0.45;ctl.enableDamping=true;ctl.dampingFactor=0.08;ctl.minDistance=140;ctl.maxDistance=600;
world.pointOfView({lat:30,lng:25,altitude:2.4});
function sizeGlobe(){const r=el.getBoundingClientRect();world.width(r.width).height(r.height);}
addEventListener('resize',sizeGlobe);new ResizeObserver(sizeGlobe).observe(el);sizeGlobe();
let idleT;const pause=()=>{if(!state.auto)return;ctl.autoRotate=false;clearTimeout(idleT);idleT=setTimeout(()=>{if(state.auto)ctl.autoRotate=true},15000)};
el.addEventListener('pointerdown',pause);el.addEventListener('wheel',pause,{passive:true});
function updUni(){const p=world.pointOfView();mat.uniforms.globeRotation.value.set(p.lng,p.lat);const s=sunPos();sunVec.set(s[0],s[1]);}
ctl.addEventListener('change',updUni);setInterval(updUni,30000);updUni();
$('#rot').classList.add('on');
$('#rot').onclick=()=>{state.auto=!state.auto;ctl.autoRotate=state.auto;$('#rot').classList.toggle('on',state.auto)};

// ---------- hotspots ----------
let hots=new Map();
function colorFor(list){
  if(list.some(i=>i.quake))return list.every(i=>i.quake)?'#b46bff':'#ff3b5c';
  if(list.some(i=>i.brk))return '#ff3b5c';
  if(list.some(i=>Date.now()-i.t<3600e3))return '#ffb020';
  return '#2ee6ff';
}
function buildHots(){
  hots=new Map();
  for(const i of filtered()){if(!i.loc)continue;const k=(Math.round(i.loc.lat*2)/2)+','+(Math.round(i.loc.lon*2)/2);let h=hots.get(k);if(!h){h={key:k,name:i.loc.name,lat:i.loc.lat,lng:i.loc.lon,items:[]};hots.set(k,h)}h.items.push(i);}
  const arr=[...hots.values()];for(const h of arr){h.n=h.items.length;h.color=colorFor(h.items);const c={};h.items.forEach(i=>c[i.loc.name]=(c[i.loc.name]||0)+1);h.name=Object.entries(c).sort((a,b)=>b[1]-a[1])[0][0];}
  world.pointsData(arr);
  const rings=arr.filter(h=>h.items.some(i=>Date.now()-i.t<6*3600e3)||h.n>=3).map(h=>({...h}));
  if(state.sel&&state.sel.loc)rings.push({lat:state.sel.loc.lat,lng:state.sel.loc.lon,color:'#ffffff',n:1,big:true});
  world.ringsData(rings);
  world.labelsData(arr.sort((a,b)=>b.n-a.n).slice(0,24));
  $('#nHot').textContent=hots.size;
}
function hotFor(i){if(!i.loc)return null;return hots.get((Math.round(i.loc.lat*2)/2)+','+(Math.round(i.loc.lon*2)/2))||null}
function flyTo(lat,lng,alt=1.15){state.auto&&(ctl.autoRotate=false);world.pointOfView({lat,lng,altitude:alt},1700);clearTimeout(idleT);idleT=setTimeout(()=>{if(state.auto)ctl.autoRotate=true},25000);}
function toast(m){const t=$('#toast');t.textContent=m;t.classList.add('show');clearTimeout(toast.t);toast.t=setTimeout(()=>t.classList.remove('show'),3500)}

// ---------- region panel ----------
function itemHTML(i,full){
  return `<article class="it${isBrk(i)?' brk':''}${state.sel&&state.sel.id===i.id?' sel':''}${i.isNew?' new':''}" data-id="${i.id}">
  <div class="meta"><span class="src">${esc(i.source)}</span><span class="tm" title="${fmtUTC(i.t)}">${fmtT(i.t)} · ${rel(i.t)}</span></div>
  <h3>${esc(i.title)}</h3>
  ${i.summary&&(full||state.sel&&state.sel.id===i.id)?`<p>${esc(i.summary)}</p>`:''}
  <div class="loc${i.loc?'':' none'}">${i.loc?'◉ '+esc(i.loc.name)+(i.loc.approx?' (περιοχή πηγής)':''):'Χωρίς γεωγραφικό σημείο'}</div>
  ${full||state.sel&&state.sel.id===i.id?`<a class="go" href="${esc(i.link)}" target="_blank" rel="noopener noreferrer">Άνοιγμα πηγής ↗</a>`:''}</article>`;
}
function openHot(key,fly){
  const h=hots.get(key);if(!h)return;state.hot=key;
  if(fly)flyTo(h.lat,h.lng,1.0);
  $('#rbody').innerHTML=`<h2>◉ ${esc(h.name)}</h2><div class="rs">${h.n} ${h.n===1?'ΕΙΔΗΣΗ':'ΕΙΔΗΣΕΙΣ'} · ΖΩΝΤΑΝΗ ΡΟΗ</div>`+h.items.slice(0,30).map(i=>itemHTML(i,true)).join('');
  $('#region').classList.remove('hidden');
}
$('#rx').onclick=()=>{$('#region').classList.add('hidden');state.hot=null};
$('#rbody').addEventListener('click',e=>{if(e.target.closest('a'))return;const a=e.target.closest('.it');if(a)selectItem(a.dataset.id,true)});

// ---------- list ----------
function renderChips(){
  const base=state.items;const cnt=k=>k==='all'?base.length:k==='brk'?base.filter(isBrk).length:base.filter(i=>i.cats.includes(k)).length;
  $('#chips').innerHTML=CATS.map(([k,l])=>`<button class="chip${k==='brk'?' brk':''}${state.cat===k?' on':''}" data-k="${k}">${l}<em>${cnt(k)}</em></button>`).join('');
}
$('#chips').addEventListener('click',e=>{const b=e.target.closest('.chip');if(!b)return;state.cat=b.dataset.k;refresh(false)});
let qt;$('#q').addEventListener('input',e=>{clearTimeout(qt);qt=setTimeout(()=>{state.q=e.target.value.trim();refresh(false)},150)});
function renderList(){
  const f=filtered();
  $('#list').innerHTML=f.length?f.slice(0,250).map(i=>itemHTML(i,false)).join(''):'<div class="empty">Καμία είδηση για αυτά τα κριτήρια.</div>';
}
$('#list').addEventListener('click',e=>{if(e.target.closest('a'))return;const a=e.target.closest('.it');if(a)selectItem(a.dataset.id,true)});
function selectItem(id,fly){
  const i=state.items.find(x=>x.id===id);if(!i)return;state.sel=i;
  buildHots();renderList();
  if(i.loc){if(fly)flyTo(i.loc.lat,i.loc.lon,1.0);const h=hotFor(i);if(h)openHot(h.key,false);
    if(innerWidth<=900)scrollTo({top:0});}
  else{toast('Η είδηση δεν περιέχει εντοπίσιμο γεωγραφικό σημείο');$('#region').classList.add('hidden')}
  const sel=document.querySelector('#list .it.sel');if(sel)sel.scrollIntoView({block:'nearest',behavior:'smooth'});
}
function refresh(keepSel=true){renderChips();buildHots();renderList();renderTicker();$('#nItems').textContent=state.items.length;if(state.hot&&hots.has(state.hot))openHot(state.hot,false);else if(state.hot){$('#region').classList.add('hidden');state.hot=null}}

// ---------- ticker ----------
let tickSig='';
function renderTicker(){
  const pool=state.items.filter(i=>!i.quake||i.mag>=5.5);
  const top=[...pool.filter(isBrk).slice(0,14),...pool.slice(0,26)].filter((i,k,a)=>a.findIndex(x=>x.id===i.id)===k).slice(0,30);
  const sig=top.map(i=>i.id).join();if(sig===tickSig)return;tickSig=sig;
  const html=top.map(i=>`<span class="s ${isBrk(i)?'b':''}">${esc(i.source.toUpperCase())}</span><span class="t">${new Date(i.t).toTimeString().slice(0,5)}</span><a data-id="${i.id}">${esc(i.title)}</a>`).join('<span class="s">◆</span>');
  const t=$('#tkt');t.innerHTML=html+'<span class="s">◆</span>'+html;t.style.animationDuration=Math.max(60,top.reduce((a,i)=>a+i.title.length,0)/9)+'s';
}
$('#tkt').addEventListener('click',e=>{const a=e.target.closest('a');if(a)selectItem(a.dataset.id,true)});

// ---------- clocks & status ----------
const ZONES=[['Αθήνα','Europe/Athens'],['Λονδίνο','Europe/London'],['Νέα Υόρκη','America/New_York'],['Λος Άντζελες','America/Los_Angeles'],['Δουβάι','Asia/Dubai'],['Πεκίνο','Asia/Shanghai'],['Τόκιο','Asia/Tokyo'],['Σίδνεϊ','Australia/Sydney'],['UTC','UTC']];
$('#clocks').innerHTML=ZONES.map(([n],i)=>`<div class="clk"><small>${n}</small><b id="ck${i}">--:--:--</b></div>`).join('');
const fm=ZONES.map(([,z])=>new Intl.DateTimeFormat('el-GR',{timeZone:z,hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}));
function tick(){const n=new Date();fm.forEach((f,i)=>{$('#ck'+i).textContent=f.format(n)});
  const led=$('#led'),st=$('#stTxt');
  if(state.lastFetch){const age=Date.now()-state.lastFetch;const next=Math.max(0,Math.round((60000-age)/1000));
    if(!state.ok||age>240000){led.className='led a';st.textContent=state.ok?'ΚΑΘΥΣΤΕΡΗΣΗ':'ΑΠΩΛΕΙΑ ΣΥΝΔΕΣΗΣ'}else{led.className='led';st.textContent='LIVE · ΣΥΝΔΕΔΕΜΕΝΟ'}
    $('#stSub').textContent=`ενημέρωση ${new Date(state.lastFetch).toTimeString().slice(0,8)} · επόμενη σε ${next}s`;}
  document.querySelectorAll('.it .tm').forEach(()=>{});
}
setInterval(tick,1000);tick();

// ---------- data ----------
async function load(){
  try{
    const r=await fetch('/api/news',{cache:'no-store'});
    if(r.status===401){location.replace('/');return}
    const j=await r.json();state.ok=true;state.lastFetch=Date.now();
    const fresh=!state.firstLoad;
    for(const i of j.items){i.isNew=fresh&&!state.seen.has(i.id);state.seen.add(i.id)}
    state.items=j.items;state.firstLoad=false;
    if(state.sel){const s=state.items.find(x=>x.id===state.sel.id);state.sel=s||state.sel}
    refresh();
    fetch('/api/status',{cache:'no-store'}).then(r=>r.json()).then(s=>{$('#nSrc').textContent=s.feedsOk}).catch(()=>{});
    if(fresh){const n=state.items.filter(i=>i.isNew).length;if(n)toast(`+${n} νέες ειδήσεις`);setTimeout(()=>{state.items.forEach(i=>i.isNew=false);renderList()},20000)}
  }catch(e){state.ok=false}
}
$('#logout').onclick=async()=>{await fetch('/api/logout',{method:'POST'});location.replace('/')};
load();setInterval(load,60000);
setInterval(()=>{renderList();},60000);
window.__gnc={state,world,selectItem,openHot};
