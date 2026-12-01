import * as sat from 'satellite.js';
const C=window.Cesium;const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const api=async p=>{const t=performance.now();const r=await fetch(p,{credentials:'same-origin'});if(r.status===401){location.href='/';throw 0;}if(!r.ok)throw new Error(p+' '+r.status);const j=await r.json();j._ms=Math.round(performance.now()-t);return j;};
const fmtZ=t=>{const d=new Date(t);const p=n=>String(n).padStart(2,'0');return p(d.getUTCDate())+p(d.getUTCHours())+p(d.getUTCMinutes())+'Z '+['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'][d.getUTCMonth()]+' '+String(d.getUTCFullYear()).slice(2);};
const iso=t=>new Date(t).toISOString().replace('.000','');
const ll=(la,lo)=>Math.abs(la).toFixed(4)+'°'+(la>=0?'N':'S')+' '+Math.abs(lo).toFixed(4)+'°'+(lo>=0?'E':'W');
// ---------- viewer ----------
const tile=(url,o={})=>new C.UrlTemplateImageryProvider({url,maximumLevel:o.max??17,credit:o.credit||'',subdomains:o.sub});
const ESRI='https://services.arcgisonline.com/ArcGIS/rest/services/';
const viewer=new C.Viewer('cesium',{baseLayer:false,baseLayerPicker:false,geocoder:false,homeButton:false,sceneModePicker:false,navigationHelpButton:false,animation:false,timeline:false,fullscreenButton:false,infoBox:false,selectionIndicator:false,requestRenderMode:false,msaaSamples:1});
const scene=viewer.scene,globe=scene.globe;
globe.enableLighting=true;globe.showGroundAtmosphere=true;globe.baseColor=C.Color.fromCssColorString('#05070a');globe.depthTestAgainstTerrain=false;
scene.skyAtmosphere.show=true;scene.highDynamicRange=false;scene.fog.enabled=true;
viewer.clock.currentTime=C.JulianDate.now();viewer.clock.shouldAnimate=true;viewer.clock.multiplier=1;
scene.screenSpaceCameraController.minimumZoomDistance=40;
const MODES={
 SAT:{label:'SATELLITE',layers:()=>[tile(ESRI+'World_Imagery/MapServer/tile/{z}/{y}/{x}',{max:19})]},
 DARK:{label:'DARK TACTICAL',layers:()=>[tile(ESRI+'Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',{max:16}),tile(ESRI+'Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',{max:16})]},
 TOPO:{label:'TOPOGRAPHIC',layers:()=>[tile(ESRI+'World_Topo_Map/MapServer/tile/{z}/{y}/{x}',{max:17})]},
 BLUE:{label:'BLUE MARBLE',layers:()=>[tile('https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_ShadedRelief_Bathymetry/default/2004-08/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg',{max:8}),tile(ESRI+'Elevation/World_Hillshade/MapServer/tile/{z}/{y}/{x}',{max:16})]}
};
let baseLayers=[],nightLayer=null;
function setMode(k){baseLayers.forEach(l=>viewer.imageryLayers.remove(l,true));baseLayers=[];MODES[k].layers().forEach((p,i)=>{const l=viewer.imageryLayers.addImageryProvider(p,i);if(k==='BLUE'&&i===1)l.alpha=.35;baseLayers.push(l);});
 if(nightLayer){viewer.imageryLayers.raiseToTop(nightLayer);}document.querySelectorAll('#modes button').forEach(b=>b.classList.toggle('on',b.dataset.k===k));}
nightLayer=viewer.imageryLayers.addImageryProvider(tile('https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png',{max:8}));
nightLayer.dayAlpha=0;nightLayer.nightAlpha=1;nightLayer.brightness=1.6;
$('modes').innerHTML=Object.entries(MODES).map(([k,m])=>`<button data-k="${k}">${m.label}</button>`).join('');
$('modes').onclick=e=>{if(e.target.dataset.k)setMode(e.target.dataset.k);};setMode('SAT');
viewer.camera.setView({destination:C.Cartesian3.fromDegrees(25,38,16e6)});
// ---------- primitives ----------
const mk=()=>({pts:scene.primitives.add(new C.PointPrimitiveCollection()),lab:scene.primitives.add(new C.LabelCollection())});
const L={news:mk(),gdelt:mk(),flights:mk(),sats:mk(),quakes:mk(),eonet:mk()};
const state={news:true,gdelt:true,flights:true,mil:true,sats:true,quakes:true,eonet:true,night:true,tv:false};
const LAYERDEF=[['news','NEWS · RSS','#d9922e'],['gdelt','GDELT EVENTS','#c9c06a'],['flights','FLIGHTS · ADS-B','#8fb4c8'],['mil','MILITARY AIR','#d64545'],['sats','SATELLITES · TLE','#b9c3cc'],['quakes','EARTHQUAKES · USGS','#c77dff'],['eonet','NASA EONET','#e0703a'],['night','CITY LIGHTS / TERMINATOR','#e8dca0'],['tv','LIVE TV','#888']];
$('layers').innerHTML=LAYERDEF.map(([k,n,c])=>`<label class="ly"><input type="checkbox" data-k="${k}" ${state[k]?'checked':''}><i style="background:${c}"></i>${n}<em id="n-${k}">…</em></label>`).join('');
const cnt=(k,v)=>{const e=$('n-'+k);if(e)e.textContent=v;};
$('layers').onchange=e=>{const k=e.target.dataset.k;state[k]=e.target.checked;
 if(L[k]){L[k].pts.show=L[k].lab.show=state[k];}if(k==='flights'||k==='mil')applyFlightVis();
 if(k==='night'){globe.enableLighting=state.night;}
 if(k==='tv'){$('tv').classList.toggle('hidden',!state.tv);if(state.tv)buildTV();}};
const P=(h,s)=>({color:C.Color.fromCssColorString(h),pixelSize:s,outlineColor:C.Color.BLACK.withAlpha(.6),outlineWidth:1});
const pos=(lo,la,h=0)=>C.Cartesian3.fromDegrees(lo,la,h);
// ---------- dossier ----------
const hud={t:null};
function priColor(p){return p;}
function openDossier(o){
 const rows=o.rows.map(([k,v])=>`<tr><td class="k">${esc(k)}</td><td class="v">${v}</td></tr>`).join('');
 $('dbody').innerHTML=`<div class="dh">Φάκελος Συμβάντος · INTEL BRIEF · ${esc(o.kind)}</div><div class="dt">${esc(o.title)}</div><span class="pri ${o.pri}">${o.pri}</span>
 <table><tr><td class="k">COORDINATES</td><td class="v">${ll(o.lat,o.lon)}<br>${o.lat.toFixed(5)}, ${o.lon.toFixed(5)}</td></tr><tr><td class="k">TIME (ZULU)</td><td class="v">${o.t?fmtZ(o.t)+'<br>'+iso(o.t):'—'}</td></tr><tr><td class="k">SOURCE</td><td class="v">${esc(o.source)}</td></tr>${rows}${o.link?`<tr><td class="k">LINK</td><td class="v"><a href="${esc(o.link)}" target="_blank" rel="noopener">${esc(o.link.slice(0,60))}</a></td></tr>`:''}</table>${o.sum?`<div class="sum">${esc(o.sum)}</div>`:''}<div class="sum" style="margin-top:10px;font-size:10px;color:var(--dim)">${esc(o.note||'')}</div>`;
 $('dossier').classList.remove('hidden');
 viewer.camera.flyTo({destination:pos(o.lon,o.lat,o.h||1.6e6),duration:1.8});
}
$('dx').onclick=()=>{$('dossier').classList.add('hidden');clearOrbit();};
// ---------- news ----------
const sizeFor=n=>n.brk?9:6;
let newsItems=[];
async function loadNews(){try{const j=await api('/api/news');L.news.pts.removeAll();L.news.lab.removeAll();newsItems=j.items.filter(i=>i.loc&&!i.quake);
 for(const n of newsItems){const age=(Date.now()-n.t)/36e5;const col=n.brk?'#d64545':age<1?'#d9922e':'#c9a86a';L.news.pts.add({position:pos(n.loc.lon,n.loc.lat,0),...P(col,sizeFor(n)),id:{kind:'news',d:n},scaleByDistance:new C.NearFarScalar(1e6,1.4,2e7,.6)});}
 cnt('news',newsItems.length);buildTicker(j.items);}catch(e){cnt('news','ERR');}}
function newsDossier(n){openDossier({kind:'NEWS',title:n.title,lat:n.loc.lat,lon:n.loc.lon,t:n.t,source:n.source,pri:n.brk?'HIGH':'ROUTINE',link:n.link,sum:n.summary,rows:[['LOCATION',esc(n.loc.name)],['CATEGORIES',esc(n.cats.join(', '))]],note:'Position = place name found in the headline (gazetteer match), not publisher-supplied coordinates.',h:1.8e6});}
function buildTicker(items){const top=items.filter(i=>!i.quake).slice(0,50);$('tkt').innerHTML=top.map((n,i)=>`<span data-i="${i}"><b>${esc(n.source)}</b>${esc(n.title)}</span>`).join('');$('tkt').onclick=e=>{const s=e.target.closest('span');if(!s)return;const n=top[+s.dataset.i];if(n.loc)newsDossier(n);else window.open(n.link,'_blank');};}
// ---------- GDELT ----------
async function loadGdelt(){try{const j=await api('/api/osint/gdelt');L.gdelt.pts.removeAll();const it=j.items.filter(i=>i.loc);for(const n of it)L.gdelt.pts.add({position:pos(n.loc.lon,n.loc.lat,0),...P('#c9c06a',5),id:{kind:'gdelt',d:n}});cnt('gdelt',it.length+'/'+j.items.length);}catch(e){cnt('gdelt','ERR');}}
// ---------- quakes / eonet ----------
const qPri=m=>m>=7?'CRITICAL':m>=6?'HIGH':m>=5?'ELEVATED':'ROUTINE';
async function loadQuakes(){try{const j=await api('/api/osint/quakes');L.quakes.pts.removeAll();for(const q of j.items)L.quakes.pts.add({position:pos(q.lon,q.lat,0),...P('#c77dff',Math.max(4,q.mag*2.2)),id:{kind:'quake',d:q}});cnt('quakes',j.items.length);}catch(e){cnt('quakes','ERR');}}
function quakeDossier(q){openDossier({kind:'SEISMIC',title:'M'+q.mag.toFixed(1)+' · '+q.place,lat:q.lat,lon:q.lon,t:q.t,source:'USGS Earthquake Hazards Program',pri:qPri(q.mag),link:q.url,rows:[['MAGNITUDE',q.mag.toFixed(1)],['DEPTH',q.depth.toFixed(1)+' km'],['TSUNAMI FLAG',q.tsunami?'YES':'no'],['USGS ALERT',esc(q.alert||'—')]],note:'Priority from magnitude: ≥7 critical, ≥6 high, ≥5 elevated.',h:1.2e6});}
const EC={wildfires:['#e0703a','HIGH'],volcanoes:['#d64545','HIGH'],severeStorms:['#6fa8dc','ELEVATED'],floods:['#4a90c8','ELEVATED'],seaLakeIce:['#9ec9d9','ROUTINE'],earthquakes:['#c77dff','ELEVATED'],landslides:['#a6845a','ELEVATED'],drought:['#c9a86a','ROUTINE'],dustHaze:['#b79e7a','ROUTINE'],snow:['#cfd8de','ROUTINE'],tempExtremes:['#e8a05a','ELEVATED']};
async function loadEonet(){try{const j=await api('/api/osint/eonet');L.eonet.pts.removeAll();for(const e of j.items){const c=EC[e.catId]||['#e0703a','ELEVATED'];e.pri=c[1];L.eonet.pts.add({position:pos(e.lon,e.lat,0),...P(c[0],e.catId==='volcanoes'?8:6),id:{kind:'eonet',d:e}});}cnt('eonet',j.items.length);}catch(e){cnt('eonet','ERR');}}
function eonetDossier(e){openDossier({kind:'NASA EONET · '+e.cat.toUpperCase(),title:e.title,lat:e.lat,lon:e.lon,t:e.t,source:'NASA EONET v3 (open events)',pri:e.pri,link:e.url,rows:[['CATEGORY',esc(e.cat)],['MAGNITUDE',e.mag!=null?e.mag+' '+esc(e.magUnit||''):'—']],note:'Priority is a fixed per-category heuristic (EONET provides no severity).',h:1.2e6});}
// ---------- flights ----------
const fl=new Map();let flProv='—';
function applyFlightVis(){for(const f of fl.values())if(f.pt)f.pt.show=state.flights&&(state.mil||!f.mil)&&(f.mil?state.mil:true);}
function upsertFlights(arr){const now=Date.now();for(const a of arr){if(a.lat==null)continue;let f=fl.get(a.id);const alt=a.alt||0;if(!f){f={pt:L.flights.pts.add({position:pos(a.lon,a.lat,alt),...P(a.mil?'#d64545':'#8fb4c8',a.mil?5:3),id:{kind:'air'}}),};f.pt.id={kind:'air',d:f};fl.set(a.id,f);}Object.assign(f,a,{seenAt:now,t0:now});f.pt.show=a.ground?false:(a.mil?state.mil:state.flights);}
 for(const [k,f] of fl)if(now-f.seenAt>150e3){L.flights.pts.remove(f.pt);fl.delete(k);}cnt('flights',[...fl.values()].filter(f=>!f.ground&&!f.mil).length);cnt('mil',[...fl.values()].filter(f=>f.mil).length);}
async function loadFlightsGlobal(){try{const j=await api('/api/osint/flights/global');flProv=j.provider;upsertFlights(j.ac);}catch(e){cnt('flights','ERR');}}
async function loadFlightsView(){const h=viewer.camera.positionCartographic.height;if(h>3.5e6)return;const r=viewer.camera.computeViewRectangle();if(!r)return;const d=C.Math.toDegrees;
 try{const j=await api(`/api/osint/flights?lamin=${d(r.south).toFixed(2)}&lomin=${d(r.west).toFixed(2)}&lamax=${d(r.north).toFixed(2)}&lomax=${d(r.east).toFixed(2)}`);flProv=j.provider;upsertFlights(j.ac);}catch(e){}}
function deadReckon(){const now=Date.now();for(const f of fl.values()){if(f.ground||f.gs==null||f.track==null)continue;const dt=(now-f.t)/1000;if(dt>180)continue;const dist=f.gs*dt/6371000;const br=f.track*Math.PI/180,la=f.lat*Math.PI/180,lo=f.lon*Math.PI/180;const la2=Math.asin(Math.sin(la)*Math.cos(dist)+Math.cos(la)*Math.sin(dist)*Math.cos(br));const lo2=lo+Math.atan2(Math.sin(br)*Math.sin(dist)*Math.cos(la),Math.cos(dist)-Math.sin(la)*Math.sin(la2));f.pt.position=pos(lo2*180/Math.PI,la2*180/Math.PI,f.alt||0);f.cl=la2*180/Math.PI;f.co=lo2*180/Math.PI;}}
setInterval(deadReckon,1000);
function airDossier(f){const sq=f.squawk;const emerg=['7500','7600','7700'].includes(sq);const pri=emerg?'CRITICAL':f.mil?'ELEVATED':'ROUTINE';
 openDossier({kind:f.mil?'MILITARY AIRCRAFT':'AIRCRAFT',title:(f.callsign||f.id||'UNKNOWN').toUpperCase()+(f.type?' · '+f.type:''),lat:f.cl??f.lat,lon:f.co??f.lon,t:f.t,source:f.src+' (live ADS-B/Mode-S)',pri,rows:[['ICAO24',esc(f.id)],['REG',esc(f.reg||'—')],['ALTITUDE',f.alt!=null?Math.round(f.alt)+' m / '+Math.round(f.alt*3.281)+' ft':'—'],['GROUND SPEED',f.gs!=null?Math.round(f.gs*1.944)+' kt':'—'],['TRACK',f.track!=null?Math.round(f.track)+'°':'—'],['VERT RATE',f.vr!=null?f.vr.toFixed(1)+' m/s':'—'],['SQUAWK',esc(sq||'—')+(emerg?' EMERGENCY':'')],['COUNTRY',esc(f.country||'—')]],note:'Position dead-reckoned between ~30 s refreshes. Priority: emergency squawk = critical, military flag = elevated.',h:4e5});}
// ---------- satellites ----------
let satObjs=[],satAt=0,orbitEnt=null;
async function satsDirect(){const G=['stations','visual','weather','gps-ops','galileo','beidou','glo-ops','resource','science','military','geo'];const map=new Map();
 await Promise.all(G.map(async g=>{try{const r=await fetch('https://celestrak.org/NORAD/elements/gp.php?GROUP='+g+'&FORMAT=json');if(!r.ok)return;for(const o of await r.json()){if(map.has(o.NORAD_CAT_ID)){map.get(o.NORAD_CAT_ID).g.push(g);continue;}o.g=[g];map.set(o.NORAD_CAT_ID,o);}}catch(e){}}));
 return {at:Date.now(),items:[...map.values()],direct:true};}
async function loadSats(){try{let j=await api('/api/osint/sats');if(!j.items.length){j=await satsDirect();if(!j.items.length){cnt('sats','0');return;}}L.sats.pts.removeAll();L.sats.lab.removeAll();satObjs=[];
 for(const o of j.items){let rec;try{rec=sat.json2satrec(o);}catch{continue;}const g=o.g[0];const col={stations:'#ffffff',gps_ops:'#6fa8dc','gps-ops':'#6fa8dc',galileo:'#6fa8dc',beidou:'#6fa8dc','glo-ops':'#6fa8dc',military:'#d64545',weather:'#7fc29b',geo:'#9a8fb8'}[g]||'#b9c3cc';
  const pt=L.sats.pts.add({position:C.Cartesian3.ZERO,...P(col,g==='stations'?6:2.5),show:false});const so={o,rec,pt,g:o.g};pt.id={kind:'sat',d:so};satObjs.push(so);}
 const iss=satObjs.find(s=>s.o.NORAD_CAT_ID===25544);if(iss){iss.lbl=L.sats.lab.add({text:'ISS',font:'11px monospace',fillColor:C.Color.WHITE,pixelOffset:new C.Cartesian2(10,-4),show:false});}
 cnt('sats',satObjs.length);satAt=j.at;propSats();}catch(e){cnt('sats','ERR');}}
function geo(so,d){const pv=sat.propagate(so.rec,d);if(!pv||!pv.position||isNaN(pv.position.x))return null;const gm=sat.gstime(d);const g=sat.eciToGeodetic(pv.position,gm);return {lat:sat.degreesLat(g.latitude),lon:sat.degreesLong(g.longitude),h:g.height*1000,v:pv.velocity?Math.hypot(pv.velocity.x,pv.velocity.y,pv.velocity.z):null};}
function propSats(){const d=new Date();for(const s of satObjs){const g=geo(s,d);if(!g){s.pt.show=false;continue;}s.pt.position=pos(g.lon,g.lat,g.h);s.pt.show=state.sats;s.cur=g;if(s.lbl){s.lbl.position=s.pt.position;s.lbl.show=state.sats;}}}
setInterval(()=>{if(state.sats&&satObjs.length)propSats();},2000);
function clearOrbit(){if(orbitEnt){viewer.entities.remove(orbitEnt);orbitEnt=null;}}
function satDossier(s){const g=s.cur||geo(s,new Date());if(!g)return;clearOrbit();const per=1440/s.o.MEAN_MOTION,pts=[];const t0=Date.now();for(let i=0;i<=120;i++){const q=geo(s,new Date(t0+i/120*per*60000));if(q)pts.push(q.lon,q.lat,q.h);}
 orbitEnt=viewer.entities.add({polyline:{positions:C.Cartesian3.fromDegreesArrayHeights(pts),width:1.2,material:C.Color.fromCssColorString('#8fb4c8').withAlpha(.8)}});
 openDossier({kind:'SATELLITE',title:s.o.OBJECT_NAME,lat:g.lat,lon:g.lon,t:Date.now(),source:'CelesTrak GP (OMM) · SGP4 propagation in browser',pri:s.g.includes('military')?'ELEVATED':'ROUTINE',link:'https://celestrak.org/NORAD/elements/gp.php?CATNR='+s.o.NORAD_CAT_ID+'&FORMAT=html',rows:[['NORAD ID',s.o.NORAD_CAT_ID],['INTL DES',esc(s.o.OBJECT_ID)],['ALTITUDE',Math.round(g.h/1000)+' km'],['VELOCITY',g.v?g.v.toFixed(2)+' km/s':'—'],['INCLINATION',(+s.o.INCLINATION).toFixed(2)+'°'],['PERIOD',per.toFixed(1)+' min'],['ELEMENT EPOCH',esc(s.o.EPOCH)],['GROUPS',esc(s.g.join(', '))]],note:'Orbit line = next full period from current elements.',h:Math.max(g.h*3.2,9e6)});}
// ---------- picking ----------
new C.ScreenSpaceEventHandler(scene.canvas).setInputAction(m=>{const p=scene.pick(m.position);if(!p||!p.id||!p.id.kind)return;const {kind,d}=p.id;
 if(kind==='news'||kind==='gdelt')newsDossier(kind==='gdelt'?{...d,source:d.domain,summary:'GDELT article ('+(d.country||'?')+', '+(d.lang||'')+'). Event position from place name in title.',cats:['gdelt'],brk:false}:d);else if(kind==='quake')quakeDossier(d);else if(kind==='eonet')eonetDossier(d);else if(kind==='air')airDossier(d);else if(kind==='sat')satDossier(d);},C.ScreenSpaceEventType.LEFT_CLICK);
// ---------- reticle / cursor ----------
const hm=new C.ScreenSpaceEventHandler(scene.canvas);
hm.setInputAction(m=>{const c=viewer.camera.pickEllipsoid(m.endPosition,globe.ellipsoid);if(!c){$('cursor').textContent='—';return;}const g=C.Cartographic.fromCartesian(c);$('cursor').textContent=ll(C.Math.toDegrees(g.latitude),C.Math.toDegrees(g.longitude));},C.ScreenSpaceEventType.MOUSE_MOVE);
setInterval(()=>{const c=viewer.camera.pickEllipsoid(new C.Cartesian2(innerWidth/2,innerHeight/2),globe.ellipsoid);const h=viewer.camera.positionCartographic.height;$('ret').textContent=(c?(()=>{const g=C.Cartographic.fromCartesian(c);return ll(C.Math.toDegrees(g.latitude),C.Math.toDegrees(g.longitude));})():'OFF-GLOBE')+'  ALT '+(h>1e6?Math.round(h/1000)+' km':Math.round(h)+' m');},300);
// ---------- clocks ----------
const ZONES=[['WASHINGTON','America/New_York'],['LONDON','Europe/London'],['ATHENS','Europe/Athens'],['MOSCOW','Europe/Moscow'],['BEIJING','Asia/Shanghai']];
const fz=ZONES.map(([n,z])=>[n,new Intl.DateTimeFormat('en-GB',{timeZone:z,hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false})]);
function tick(){const d=new Date();$('clocks').innerHTML=`<div class="z"><small>ZULU · UTC</small><b>${d.toISOString().slice(11,19)}Z</b> ${d.toISOString().slice(0,10)}</div>`+fz.map(([n,f])=>`<div><small>${n}</small>${f.format(d)}</div>`).join('');}
tick();setInterval(tick,1000);
// ---------- markets ----------
async function loadMarkets(){try{const j=await api('/api/osint/markets');const f=(r)=>r.price>=1000?r.price.toLocaleString('en-US',{maximumFractionDigits:2}):r.price.toFixed(r.price<10?4:2);
 let h='',cls='';for(const r of j.items){if(r.cls!==cls){cls=r.cls;h+=`<h4>${{oil:'ENERGY',metal:'METALS',index:'INDICES',fx:'CURRENCIES',crypto:'CRYPTO'}[cls]}</h4>`;}
  h+=r.err?`<div class="mk"><span>${esc(r.name)}</span><span class="dn">n/a</span><span></span></div>`:`<div class="mk" title="${esc(r.src)}"><span>${esc(r.name)}</span><span>${f(r)}</span><span class="${r.chg>=0?'up':'dn'}">${r.chg==null?'':(r.chg>=0?'+':'')+r.chg.toFixed(2)+'%'}</span></div>`;}
 $('mkts').innerHTML=h||'unavailable';}catch(e){$('mkts').textContent='unavailable';}}
// ---------- TV ----------
const TV=[['AL JAZEERA ENGLISH','UCNye-wNBqNL5ZzHSJj3l8Bg'],['FRANCE 24 ENGLISH','UCQfwfsi5VrQ8yKZ-UWmAEFg'],['DW NEWS','UCknLrEdhRCp1aegoMqRaCZg'],['SKY NEWS','UCoMdktPbSTixAyNGwb-UYkQ']];
let tvBuilt=false;function buildTV(){if(tvBuilt)return;tvBuilt=true;$('tvg').innerHTML=TV.map(([n,c],i)=>`<div class="tile"><iframe src="https://www.youtube.com/embed/live_stream?channel=${c}&autoplay=1&mute=1&playsinline=1" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe><span>${n}</span><a href="https://www.youtube.com/channel/${c}/live" target="_blank" rel="noopener">YouTube ↗</a></div>`).join('');}
$('tvx').onclick=()=>{state.tv=false;$('tv').classList.add('hidden');document.querySelector('[data-k=tv]').checked=false;};
cnt('tv','4');
// ---------- feed status ----------
function led(c,t,s){$('led').className='led '+c;$('feedTxt').textContent=t;$('feedSub').textContent=s;}
async function status(){try{const j=await api('/api/osint/status');const src=Object.entries(j.sources);const ok=src.filter(([,v])=>v.ok).length;const bad=src.length-ok;
 led(bad?'warn':'ok','LIVE FEED',ok+'/'+src.length+' ONLINE · '+j._ms+' ms');
 $('fbody').innerHTML=`<table>${src.map(([k,v])=>`<tr><td class="k">${esc(k.toUpperCase())}</td><td class="v ${v.ok?'up':'dn'}">${v.ok?'ONLINE':'OFFLINE'}${v.count!=null?' · '+esc(v.count):''}${v.ms?' · '+v.ms+' ms':''}${v.ok?'<br><span style="color:var(--dim)">'+Math.round((j.now-v.at)/1000)+' s ago</span>':'<br>'+esc(v.err||'')}</td></tr>`).join('')}</table><div class="sum" style="font-size:10px;color:var(--dim)">Flights provider now: ${esc(flProv)}. Latency = browser→server round trip.</div>`;}catch(e){led('bad','OFFLINE','no link');}}
$('feedBtn').onclick=()=>$('feedPanel').classList.toggle('hidden');$('fx').onclick=()=>$('feedPanel').classList.add('hidden');
$('logout').onclick=async()=>{await fetch('/api/logout');location.href='/';};
// ---------- boot ----------
const every=(f,ms)=>{f();setInterval(f,ms);};
every(loadNews,120e3);every(loadQuakes,120e3);every(loadEonet,10*6e4);every(loadMarkets,60e3);every(loadGdelt,6*6e4);every(loadFlightsGlobal,30e3);every(status,10e3);
let sT=0;(function trySats(){loadSats().then(()=>{if(!satObjs.length&&++sT<30)setTimeout(trySats,20e3);});})();
setInterval(loadFlightsView,25e3);viewer.camera.moveEnd.addEventListener(()=>setTimeout(loadFlightsView,300));
setInterval(()=>{const h=viewer.camera.positionCartographic.height;const want=state.night&&h>1.2e6;if(nightLayer.show!==want)nightLayer.show=want;},400);
window.__ops={viewer,state,fl};
