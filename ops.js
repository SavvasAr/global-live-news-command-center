import * as sat from 'satellite.js';
import kit from './kit.js';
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
const state={news:true,gdelt:true,flights:true,mil:true,sats:true,quakes:true,eonet:true,night:true,tv:false};
globe.enableLighting=true;globe.showGroundAtmosphere=true;globe.baseColor=C.Color.fromCssColorString('#05070a');globe.depthTestAgainstTerrain=false;
scene.skyAtmosphere.show=true;scene.highDynamicRange=false;scene.fog.enabled=true;
viewer.clock.currentTime=C.JulianDate.now();viewer.clock.shouldAnimate=true;viewer.clock.multiplier=1;
scene.screenSpaceCameraController.minimumZoomDistance=40;
const MODES={
 SAT:{label:'SATELLITE',layers:()=>[tile(ESRI+'World_Imagery/MapServer/tile/{z}/{y}/{x}',{max:19})]},
 DARK:{label:'DARK TACTICAL',layers:()=>[tile(ESRI+'Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',{max:16}),tile(ESRI+'Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',{max:16})]},
 TOPO:{label:'TOPOGRAPHIC',layers:()=>[tile(ESRI+'World_Topo_Map/MapServer/tile/{z}/{y}/{x}',{max:17})]},
 FLIR:{label:'FLIR / THERMAL',post:'flir',layers:()=>MODES.SAT.layers()},
 NVG:{label:'NVG / NIGHT VISION',post:'nvg',layers:()=>MODES.SAT.layers()},
 BLUE:{label:'BLUE MARBLE',layers:()=>[tile('https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_ShadedRelief_Bathymetry/default/2004-08/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg',{max:8}),tile(ESRI+'Elevation/World_Hillshade/MapServer/tile/{z}/{y}/{x}',{max:16})]}
};
let baseLayers=[],nightLayer=null;
let postSt=null;
const FLIR=`uniform sampler2D colorTexture;in vec2 v_textureCoordinates;
void main(){vec4 c=texture(colorTexture,v_textureCoordinates);float l=dot(c.rgb,vec3(.299,.587,.114));l=clamp((l-.08)*1.5,0.,1.);
vec3 a=vec3(0.,0.,.05),b=vec3(.35,0.,.5),d=vec3(.9,.15,.1),e=vec3(1.,.75,.1),f=vec3(1.);
vec3 o=l<.25?mix(a,b,l/.25):l<.5?mix(b,d,(l-.25)/.25):l<.75?mix(d,e,(l-.5)/.25):mix(e,f,(l-.75)/.25);
out_FragColor=vec4(o,1.);}`;
function setPost(kind){if(postSt){scene.postProcessStages.remove(postSt);postSt=null;}globe.enableLighting=!kind&&state.night;document.body.classList.toggle('nvg',kind==='nvg');document.body.classList.toggle('flir',kind==='flir');
 if(kind==='nvg'){postSt=C.PostProcessStageLibrary.createNightVisionStage();scene.postProcessStages.add(postSt);}
 if(kind==='flir'){postSt=new C.PostProcessStage({fragmentShader:FLIR});scene.postProcessStages.add(postSt);}}
function setMode(k){setPost(MODES[k].post);baseLayers.forEach(l=>viewer.imageryLayers.remove(l,true));baseLayers=[];MODES[k].layers().forEach((p,i)=>{const l=viewer.imageryLayers.addImageryProvider(p,i);if(k==='BLUE'&&i===1)l.alpha=.35;baseLayers.push(l);});
 if(nightLayer){viewer.imageryLayers.raiseToTop(nightLayer);}document.querySelectorAll('#modes button').forEach(b=>b.classList.toggle('on',b.dataset.k===k));}
nightLayer=viewer.imageryLayers.addImageryProvider(tile('https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png',{max:8}));
nightLayer.dayAlpha=0;nightLayer.nightAlpha=1;nightLayer.brightness=1.6;
$('modes').innerHTML=Object.entries(MODES).map(([k,m])=>`<button data-k="${k}">${m.label}</button>`).join('');
$('modes').onclick=e=>{if(e.target.dataset.k)setMode(e.target.dataset.k);};setMode('SAT');
viewer.camera.setView({destination:C.Cartesian3.fromDegrees(25,38,16e6)});
// ---------- primitives ----------
const mk=()=>({pts:scene.primitives.add(new C.PointPrimitiveCollection()),lab:scene.primitives.add(new C.LabelCollection())});
const L={news:mk(),gdelt:mk(),flights:mk(),sats:mk(),quakes:mk(),eonet:mk()};
const LAYERDEF=[['news','NEWS · RSS','#d9922e'],['gdelt','GDELT EVENTS','#c9c06a'],['flights','FLIGHTS · ADS-B','#8fb4c8'],['mil','MILITARY AIR','#d64545'],['sats','SATELLITES · TLE','#b9c3cc'],['quakes','EARTHQUAKES · USGS','#c77dff'],['eonet','NASA EONET','#e0703a'],['night','CITY LIGHTS / TERMINATOR','#e8dca0'],['radar','WEATHER RADAR · RAINVIEWER','#6fa8dc'],['cp','CHOKEPOINTS (STATIC)','#e8e8e8'],['tv','LIVE TV','#888']];
$('layers').innerHTML=LAYERDEF.map(([k,n,c])=>`<label class="ly"><input type="checkbox" data-k="${k}" ${state[k]?'checked':''}><i style="background:${c}"></i>${n}<em id="n-${k}">…</em></label>`).join('');
const cnt=(k,v)=>{const e=$('n-'+k);if(e)e.textContent=v;};
$('layers').onchange=e=>{const k=e.target.dataset.k;state[k]=e.target.checked;if(k==='radar')toggleRadar(state.radar);
 if(L[k]){L[k].pts.show=L[k].lab.show=state[k];}if(k==='flights'||k==='mil')applyFlightVis();
 if(k==='night'){globe.enableLighting=state.night;}
 if(k==='tv'){$('tv').classList.toggle('hidden',!state.tv);if(state.tv)buildTV();}};
const P=(h,s)=>({color:C.Color.fromCssColorString(h),pixelSize:s,outlineColor:C.Color.BLACK.withAlpha(.6),outlineWidth:1});
const pos=(lo,la,h=0)=>C.Cartesian3.fromDegrees(lo,la,h);
// ---------- dossier ----------
const hud={t:null};
function priColor(p){return p;}
let curDoss=null;
function openDossier(o){curDoss=o;
 const rows=o.rows.map(([k,v])=>`<tr><td class="k">${esc(k)}</td><td class="v">${v}</td></tr>`).join('');
 $('dbody').innerHTML=`<div class="dh">Φάκελος Συμβάντος · INTEL BRIEF · ${esc(o.kind)}</div><div class="dt">${esc(o.title)}</div><span class="pri ${o.pri}">${o.pri}</span>
 <table><tr><td class="k">COORDINATES</td><td class="v">${fmtAll(o.lat,o.lon)}<br>${o.lat.toFixed(5)}, ${o.lon.toFixed(5)}</td></tr><tr><td class="k">TIME (ZULU)</td><td class="v">${o.t?fmtZ(o.t)+'<br>'+iso(o.t):'—'}</td></tr><tr><td class="k">SOURCE</td><td class="v">${esc(o.source)}</td></tr>${rows}${o.link?`<tr><td class="k">LINK</td><td class="v"><a href="${esc(o.link)}" target="_blank" rel="noopener">${esc(o.link.slice(0,60))}</a></td></tr>`:''}</table>${o.sum?`<div class="sum">${esc(o.sum)}</div>`:''}<div class="sum" style="margin-top:10px;font-size:10px;color:var(--dim)">${esc(o.note||'')}</div><div class="exp"><button id="dexh">EXPORT BRIEF · HTML</button><button id="dexj">EXPORT · JSON</button></div>`;
 $('dossier').classList.remove('hidden');
 viewer.camera.flyTo({destination:pos(o.lon,o.lat,o.h||1.6e6),duration:1.8});
}
$('dx').onclick=()=>{$('dossier').classList.add('hidden');clearOrbit();};
// ---------- news ----------
const sizeFor=n=>n.brk?9:6;
let newsItems=[];
async function loadNews(){try{const j=await api('/api/news');L.news.pts.removeAll();L.news.lab.removeAll();newsItems=j.items.filter(i=>i.loc&&!i.quake);
 for(const n of newsItems){const age=(Date.now()-n.t)/36e5;const col=n.brk?'#d64545':age<1?'#d9922e':'#c9a86a';L.news.pts.add({position:pos(n.loc.lon,n.loc.lat,0),...P(col,sizeFor(n)),id:{kind:'news',d:n},scaleByDistance:new C.NearFarScalar(1e6,1.4,2e7,.6)});}
 cnt('news',newsItems.length);buildTicker(j.items);window.__kitCheck&&window.__kitCheck(j.items.filter(n=>!n.quake).map(n=>({kind:'news',id:n.id,title:n.title,t:n.t,open:()=>n.loc?newsDossier(n):window.open(n.link,'_blank')})));window.__applyTime&&window.__applyTime();}catch(e){cnt('news','ERR');}}
function newsDossier(n){openDossier({kind:'NEWS',title:n.title,lat:n.loc.lat,lon:n.loc.lon,t:n.t,source:n.source,pri:n.brk?'HIGH':'ROUTINE',link:n.link,sum:n.summary,rows:[['LOCATION',esc(n.loc.name)],['CATEGORIES',esc(n.cats.join(', '))]],note:'Position = place name found in the headline (gazetteer match), not publisher-supplied coordinates.',h:1.8e6});}
function buildTicker(items){const top=items.filter(i=>!i.quake).slice(0,50);$('tkt').innerHTML=top.map((n,i)=>`<span data-i="${i}"><b>${esc(n.source)}</b>${esc(n.title)}</span>`).join('');$('tkt').onclick=e=>{const s=e.target.closest('span');if(!s)return;const n=top[+s.dataset.i];if(n.loc)newsDossier(n);else window.open(n.link,'_blank');};}
// ---------- GDELT ----------
async function loadGdelt(){try{const j=await api('/api/osint/gdelt');L.gdelt.pts.removeAll();const it=j.items.filter(i=>i.loc);for(const n of it)L.gdelt.pts.add({position:pos(n.loc.lon,n.loc.lat,0),...P('#c9c06a',5),id:{kind:'gdelt',d:n}});cnt('gdelt',it.length+'/'+j.items.length);window.__applyTime&&window.__applyTime();}catch(e){cnt('gdelt','ERR');}}
// ---------- quakes / eonet ----------
const qPri=m=>m>=7?'CRITICAL':m>=6?'HIGH':m>=5?'ELEVATED':'ROUTINE';
async function loadQuakes(){try{const j=await api('/api/osint/quakes');L.quakes.pts.removeAll();for(const q of j.items)L.quakes.pts.add({position:pos(q.lon,q.lat,0),...P('#c77dff',Math.max(4,q.mag*2.2)),id:{kind:'quake',d:q}});cnt('quakes',j.items.length);window.__applyTime&&window.__applyTime();window.__kitCheck&&window.__kitCheck(j.items.map(q=>({kind:'quake',id:q.id,title:'M'+q.mag.toFixed(1)+' '+q.place,t:q.t,open:()=>quakeDossier(q)})));}catch(e){cnt('quakes','ERR');}}
function quakeDossier(q){openDossier({kind:'SEISMIC',title:'M'+q.mag.toFixed(1)+' · '+q.place,lat:q.lat,lon:q.lon,t:q.t,source:'USGS Earthquake Hazards Program',pri:qPri(q.mag),link:q.url,rows:[['MAGNITUDE',q.mag.toFixed(1)],['DEPTH',q.depth.toFixed(1)+' km'],['TSUNAMI FLAG',q.tsunami?'YES':'no'],['USGS ALERT',esc(q.alert||'—')]],note:'Priority from magnitude: ≥7 critical, ≥6 high, ≥5 elevated.',h:1.2e6});}
const EC={wildfires:['#e0703a','HIGH'],volcanoes:['#d64545','HIGH'],severeStorms:['#6fa8dc','ELEVATED'],floods:['#4a90c8','ELEVATED'],seaLakeIce:['#9ec9d9','ROUTINE'],earthquakes:['#c77dff','ELEVATED'],landslides:['#a6845a','ELEVATED'],drought:['#c9a86a','ROUTINE'],dustHaze:['#b79e7a','ROUTINE'],snow:['#cfd8de','ROUTINE'],tempExtremes:['#e8a05a','ELEVATED']};
async function loadEonet(){try{const j=await api('/api/osint/eonet');L.eonet.pts.removeAll();for(const e of j.items){const c=EC[e.catId]||['#e0703a','ELEVATED'];e.pri=c[1];L.eonet.pts.add({position:pos(e.lon,e.lat,0),...P(c[0],e.catId==='volcanoes'?8:6),id:{kind:'eonet',d:e}});}cnt('eonet',j.items.length);window.__applyTime&&window.__applyTime();window.__kitCheck&&window.__kitCheck(j.items.map(e=>({kind:'eonet',id:e.id,title:e.title,t:e.t,open:()=>eonetDossier(e)})));}catch(e){cnt('eonet','ERR');}}
function eonetDossier(e){openDossier({kind:'NASA EONET · '+e.cat.toUpperCase(),title:e.title,lat:e.lat,lon:e.lon,t:e.t,source:'NASA EONET v3 (open events)',pri:e.pri,link:e.url,rows:[['CATEGORY',esc(e.cat)],['MAGNITUDE',e.mag!=null?e.mag+' '+esc(e.magUnit||''):'—']],note:'Priority is a fixed per-category heuristic (EONET provides no severity).',h:1.2e6});}
// ---------- flights ----------
var trailPC;const fl=new Map();let flProv='—';
function applyFlightVis(){for(const f of fl.values())if(f.pt)f.pt.show=state.flights&&(state.mil||!f.mil)&&(f.mil?state.mil:true);}
function upsertFlights(arr){const now=Date.now();for(const a of arr){if(a.lat==null)continue;let f=fl.get(a.id);const alt=a.alt||0;if(!f){f={pt:L.flights.pts.add({position:pos(a.lon,a.lat,alt),...P(a.mil?'#d64545':'#8fb4c8',a.mil?5:3),id:{kind:'air'}}),};f.pt.id={kind:'air',d:f};fl.set(a.id,f);}Object.assign(f,a,{seenAt:now,t0:now});f.pt.show=a.ground?false:(a.mil?state.mil:state.flights);}
 for(const [k,f] of fl)if(now-f.seenAt>150e3){L.flights.pts.remove(f.pt);if(f.vec)trailPC.remove(f.vec);if(f.tr)trailPC.remove(f.tr);fl.delete(k);}cnt('flights',[...fl.values()].filter(f=>!f.ground&&!f.mil).length);cnt('mil',[...fl.values()].filter(f=>f.mil).length);}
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
new C.ScreenSpaceEventHandler(scene.canvas).setInputAction(m=>{if(window.__tool)return;const p=scene.pick(m.position);if(!p||!p.id||!p.id.kind)return;const {kind,d}=p.id;
 if(kind==='cp')openDossier({kind:'CHOKEPOINT',title:d[0],lat:d[1],lon:d[2],t:null,source:'Static strategic reference list (not a live feed)',pri:'ROUTINE',rows:[],sum:d[3],h:9e5});else if(kind==='news'||kind==='gdelt')newsDossier(kind==='gdelt'?{...d,source:d.domain,summary:'GDELT article ('+(d.country||'?')+', '+(d.lang||'')+'). Event position from place name in title.',cats:['gdelt'],brk:false}:d);else if(kind==='quake')quakeDossier(d);else if(kind==='eonet')eonetDossier(d);else if(kind==='air')airDossier(d);else if(kind==='sat')satDossier(d);},C.ScreenSpaceEventType.LEFT_CLICK);
// ---------- reticle / cursor ----------
const hm=new C.ScreenSpaceEventHandler(scene.canvas);
hm.setInputAction(m=>{const c=viewer.camera.pickEllipsoid(m.endPosition,globe.ellipsoid);if(!c){$('cursor').textContent='—';return;}const g=C.Cartographic.fromCartesian(c);{const la=C.Math.toDegrees(g.latitude),lo=C.Math.toDegrees(g.longitude);$('cursor').innerHTML=ll(la,lo)+' · '+dms(la,'N','S')+' '+dms(lo,'E','W')+' · MGRS '+mgrs(la,lo);}},C.ScreenSpaceEventType.MOUSE_MOVE);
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
setInterval(()=>{const h=viewer.camera.positionCartographic.height;const want=state.night&&h>1.2e6&&!postSt;if(nightLayer.show!==want)nightLayer.show=want;},400);
// ---------- weather radar (RainViewer) ----------
state.radar=false;let radarLayer=null;
async function toggleRadar(on){if(!on){if(radarLayer){viewer.imageryLayers.remove(radarLayer,true);radarLayer=null;}cnt('radar','OFF');return;}
 try{const j=await (await fetch('https://api.rainviewer.com/public/weather-maps.json')).json();const f=j.radar.past[j.radar.past.length-1];
  radarLayer=viewer.imageryLayers.addImageryProvider(new C.UrlTemplateImageryProvider({url:j.host+f.path+'/256/{z}/{x}/{y}/2/1_1.png',maximumLevel:7}));radarLayer.alpha=.65;cnt('radar',iso(f.time*1000).slice(11,16)+'Z');}
 catch(e){cnt('radar','ERR');}}
setInterval(()=>{if(state.radar){toggleRadar(false).then(()=>toggleRadar(true));}},600e3);
// ---------- chokepoints (static strategic reference data, not a live feed) ----------
const CP=[['Strait of Hormuz',26.57,56.25,'~21% of global oil consumption transits; Iran / Oman. Narrowest shipping lanes about 3 km wide each way.'],['Suez Canal',30.46,32.35,'Links Mediterranean and Red Sea; Egypt. Roughly 12% of global trade.'],['Bab-el-Mandeb',12.58,43.33,'Red Sea southern gate between Yemen and Djibouti / Eritrea.'],['Bosphorus',41.12,29.05,'Black Sea to Marmara; Turkey; Montreux Convention governs warships.'],['Dardanelles',40.2,26.4,'Marmara to Aegean; Turkey.'],['Strait of Malacca',2.5,101.5,'Indian Ocean to South China Sea; busiest oil route to East Asia.'],['Singapore Strait',1.2,103.8,'Eastern end of Malacca route; major transshipment hub.'],['Strait of Gibraltar',35.96,-5.5,'Atlantic to Mediterranean; Spain / Morocco.'],['Panama Canal',9.08,-79.68,'Atlantic to Pacific; Panama.'],['Taiwan Strait',24.5,119.5,'Between China and Taiwan; key for semiconductor supply chain.'],['Danish Straits',55.7,12.7,'Baltic Sea outlet; Denmark / Sweden.'],['Cape of Good Hope',-34.36,18.47,'Alternative route around Africa when Suez / Red Sea is disrupted.'],['GIUK Gap',62,-18,'Greenland-Iceland-UK naval chokepoint into the North Atlantic.']];
L.cp=mk();for(const c of CP)L.cp.pts.add({position:pos(c[2],c[1],0),...P('#e8e8e8',7),id:{kind:'cp',d:c}});
state.cp=true;
// ---------- coordinate formats ----------
const dms=(v,p,n)=>{const a=Math.abs(v),d=Math.floor(a),m=Math.floor((a-d)*60),s=((a-d)*60-m)*60;return d+'°'+String(m).padStart(2,'0')+'\''+s.toFixed(1).padStart(4,'0')+'"'+(v>=0?p:n);};
function mgrs(lat,lon){if(lat<-80||lat>84)return 'n/a (polar)';const a=6378137,f=1/298.257223563,k0=.9996,e2=f*(2-f),ep2=e2/(1-e2);let zone=Math.floor((lon+180)/6)+1;
 if(lat>=56&&lat<64&&lon>=3&&lon<12)zone=32;const lon0=((zone-1)*6-180+3)*Math.PI/180,p=lat*Math.PI/180,l=lon*Math.PI/180;
 const N=a/Math.sqrt(1-e2*Math.sin(p)**2),T=Math.tan(p)**2,Cc=ep2*Math.cos(p)**2,A=Math.cos(p)*(l-lon0);
 const M=a*((1-e2/4-3*e2**2/64-5*e2**3/256)*p-(3*e2/8+3*e2**2/32+45*e2**3/1024)*Math.sin(2*p)+(15*e2**2/256+45*e2**3/1024)*Math.sin(4*p)-(35*e2**3/3072)*Math.sin(6*p));
 let E=k0*N*(A+(1-T+Cc)*A**3/6+(5-18*T+T*T+72*Cc-58*ep2)*A**5/120)+500000;let Nn=k0*(M+N*Math.tan(p)*(A*A/2+(5-T+9*Cc+4*Cc*Cc)*A**4/24+(61-58*T+T*T+600*Cc-330*ep2)*A**6/720));if(lat<0)Nn+=1e7;
 const bands='CDEFGHJKLMNPQRSTUVWXX',band=bands[Math.floor((lat+80)/8)];const setc=(zone-1)%3;const cols=['ABCDEFGH','JKLMNPQR','STUVWXYZ'][setc],rows='ABCDEFGHJKLMNPQRSTUV';
 const c=cols[Math.floor(E/1e5)-1],r=rows[(Math.floor(Nn/1e5)+((zone%2)?0:5))%20];const z=(n)=>String(Math.floor(n%1e5)).padStart(5,'0');return zone+band+' '+c+r+' '+z(E)+' '+z(Nn);}
const fmtAll=(la,lo)=>ll(la,lo)+'<br>'+dms(la,'N','S')+' '+dms(lo,'E','W')+'<br>MGRS '+mgrs(la,lo);
window.__mgrs=mgrs;
window.__ops={viewer,state,fl,L,openDossier,cur:()=>curDoss};
kit(window.__ops);
// ---------- flight trails + heading vectors ----------
trailPC=scene.primitives.add(new C.PolylineCollection());
function destPt(la,lo,brg,m){const d=m/6371000,b=brg*Math.PI/180,p=la*Math.PI/180,l=lo*Math.PI/180;const p2=Math.asin(Math.sin(p)*Math.cos(d)+Math.cos(p)*Math.sin(d)*Math.cos(b));const l2=l+Math.atan2(Math.sin(b)*Math.sin(d)*Math.cos(p),Math.cos(d)-Math.sin(p)*Math.sin(p2));return [l2*180/Math.PI,p2*180/Math.PI];}
function updTrails(){const h=viewer.camera.positionCartographic.height;const on=state.flights&&h<6e6;
 for(const f of fl.values()){
  if(!on||f.ground||f.lat==null||(f.mil?!state.mil:!state.flights)){if(f.vec)f.vec.show=false;if(f.tr)f.tr.show=false;continue;}
  const la=f.cl??f.lat,lo=f.co??f.lon,alt=f.alt||0;
  const hist=f.hist||(f.hist=[]);const last=hist[hist.length-1];
  if(!last||Math.abs(last[0]-lo)+Math.abs(last[1]-la)>0.002){hist.push([lo,la,alt]);if(hist.length>14)hist.shift();}
  const col=C.Color.fromCssColorString(f.mil?'#d64545':'#8fb4c8');
  if(f.gs!=null&&f.track!=null){const len=Math.max(f.gs*90,4000);const e=destPt(la,lo,f.track,len);const pts=[pos(lo,la,alt),pos(e[0],e[1],alt)];
   if(!f.vec)f.vec=trailPC.add({positions:pts,width:1.6,material:C.Material.fromType('Color',{color:col.withAlpha(.95)})});else{f.vec.positions=pts;}f.vec.show=true;}
  if(hist.length>1){const pts=hist.map(p=>pos(p[0],p[1],p[2]));pts.push(pos(lo,la,alt));
   if(!f.tr)f.tr=trailPC.add({positions:pts,width:1,material:C.Material.fromType('Color',{color:col.withAlpha(.4)})});else f.tr.positions=pts;f.tr.show=true;}
 }}
setInterval(updTrails,4000);setTimeout(updTrails,6000);
// ---------- pulsing beacons (breaking news, M4.5+ quakes, volcano/wildfire severity) ----------
const beac=scene.primitives.add(new C.PointPrimitiveCollection());let beacList=[];
function buildBeacons(){beac.removeAll();beacList=[];
 const add=(lo,la,col)=>{const p=beac.add({position:pos(lo,la,0),pixelSize:10,color:C.Color.TRANSPARENT,outlineColor:C.Color.fromCssColorString(col),outlineWidth:2,disableDepthTestDistance:Number.POSITIVE_INFINITY});beacList.push({p,col,ph:Math.random()*2});};
 if(state.news)for(let i=0;i<L.news.pts.length;i++){const q=L.news.pts.get(i);const d=q.id&&q.id.d;if(d&&d.brk&&d.loc)add(d.loc.lon,d.loc.lat,'#d64545');}
 if(state.quakes)for(let i=0;i<L.quakes.pts.length;i++){const q=L.quakes.pts.get(i);const d=q.id&&q.id.d;if(d&&d.mag>=4.5)add(d.lon,d.lat,'#c77dff');}
 if(state.eonet)for(let i=0;i<L.eonet.pts.length;i++){const q=L.eonet.pts.get(i);const d=q.id&&q.id.d;if(d&&d.catId==='volcanoes')add(d.lon,d.lat,'#e0703a');}}
setInterval(buildBeacons,20000);setTimeout(buildBeacons,8000);
scene.preRender.addEventListener(()=>{const t=performance.now()/1000;for(const b of beacList){const k=((t+b.ph)%2)/2;b.p.pixelSize=8+k*34;b.p.outlineColor=C.Color.fromCssColorString(b.col).withAlpha(1-k);}});
// ---------- 3D buildings (OpenFreeMap vector tiles, keyless: OSM building footprints + heights) ----------
import {VectorTile} from '@mapbox/vector-tile';import {PbfReader} from 'pbf';
let bldPrim=null,bldKey='',bldBusy=false,bldTpl=null;const bldSt={n:0,msg:''};window.__bld=bldSt;
const tf=(u,ms=15000)=>{const c=new AbortController();setTimeout(()=>c.abort(),ms);return fetch(u,{signal:c.signal});};
async function loadBuildings(){const h=viewer.camera.positionCartographic.height;if(h>2500){if(bldPrim)bldPrim.show=false;return;}if(bldBusy)return;
 const cp=viewer.camera.pickEllipsoid(new C.Cartesian2(innerWidth/2,innerHeight/2),globe.ellipsoid);if(!cp)return;const g=C.Cartographic.fromCartesian(cp);const la=C.Math.toDegrees(g.latitude),lo=C.Math.toDegrees(g.longitude);
 const Z=14,n=2**Z,x0=Math.floor((lo+180)/360*n),y0=Math.floor((1-Math.log(Math.tan(la*Math.PI/180)+1/Math.cos(la*Math.PI/180))/Math.PI)/2*n);
 const key=x0+','+y0;if(key===bldKey){if(bldPrim)bldPrim.show=true;return;}bldBusy=true;
 try{if(!bldTpl){const r=await tf('https://tiles.openfreemap.org/planet');bldTpl=(await r.json()).tiles[0];}
  const reqs=[];for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++){const x=x0+dx,y=y0+dy;reqs.push(tf(bldTpl.replace('{z}',Z).replace('{x}',x).replace('{y}',y)).then(r=>r.ok?r.arrayBuffer():null).then(b=>b?{x,y,vt:new VectorTile(new PbfReader(b))}:null).catch(()=>null));}
  const tiles=(await Promise.all(reqs)).filter(Boolean).sort((a,b)=>(Math.abs(a.x-x0)+Math.abs(a.y-y0))-(Math.abs(b.x-x0)+Math.abs(b.y-y0)));const inst=[];
  for(const t of tiles){const lay=t.vt.layers.building;if(!lay)continue;for(let i=0;i<lay.length&&inst.length<12000;i++){const f=lay.feature(i);const p=f.properties;const top=Math.min(+p.render_height||6,400),base=Math.min(+p.render_min_height||0,top);const gj=f.toGeoJSON(t.x,t.y,Z);const gm=gj.geometry;const polys=gm.type==='Polygon'?[gm.coordinates]:gm.type==='MultiPolygon'?gm.coordinates:[];
   for(const pc of polys){const ring=pc[0];if(!ring||ring.length<4)continue;const flat=[];for(const q of ring)flat.push(q[0],q[1]);
    inst.push(new C.GeometryInstance({geometry:new C.PolygonGeometry({polygonHierarchy:new C.PolygonHierarchy(C.Cartesian3.fromDegreesArray(flat)),height:base,extrudedHeight:top,vertexFormat:C.PerInstanceColorAppearance.VERTEX_FORMAT}),attributes:{color:C.ColorGeometryInstanceAttribute.fromColor(C.Color.fromHsl(.58,.1,.5+Math.min(top,80)/260,.42))}}));}}}
  if(bldPrim)scene.primitives.remove(bldPrim);bldPrim=null;
  if(inst.length)bldPrim=scene.primitives.add(new C.Primitive({geometryInstances:inst,appearance:new C.PerInstanceColorAppearance({translucent:true,closed:true}),asynchronous:true}));
  bldKey=key;bldSt.n=inst.length;bldSt.msg='ok '+tiles.length+' tiles';
 }catch(e){bldSt.msg=String(e.message||e);}bldBusy=false;}
viewer.camera.moveEnd.addEventListener(()=>setTimeout(loadBuildings,400));
window.__cv=viewer;
