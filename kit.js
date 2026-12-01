// Tactical toolkit: range rings, ruler, area, pins, timeline, watchlist, export.
export default function kit(X){
const C=window.Cesium,{viewer,state,L}=X;const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const bar=document.createElement('div');bar.id='kitbar';
bar.innerHTML=['RULER','AREA','RANGE','PIN','TIME','WATCH'].map(k=>`<button data-t="${k}">${k}</button>`).join('')+'<button data-t="CLEAR">CLEAR</button>';
document.body.appendChild(bar);
const panel=document.createElement('div');panel.id='kit';panel.className='hidden';document.body.appendChild(panel);
const hint=document.createElement('div');hint.id='kithint';hint.className='hidden';document.body.appendChild(hint);
const toastEl=document.createElement('div');toastEl.id='alerttoast';document.body.appendChild(toastEl);
let tool=null,pts=[],cur=null;const ents=[];
const add=e=>{const x=viewer.entities.add(e);ents.push(x);return x;};
const R=6371008.8;
const toLL=c=>{const g=C.Cartographic.fromCartesian(c);return [C.Math.toDegrees(g.longitude),C.Math.toDegrees(g.latitude)];};
function geoDist(a,b){const g=new C.EllipsoidGeodesic(C.Cartographic.fromDegrees(a[0],a[1]),C.Cartographic.fromDegrees(b[0],b[1]));return g.surfaceDistance;}
const fmtD=m=>(m/1000).toFixed(m<1e5?2:1)+' km · '+(m/1852).toFixed(m<1e5?2:1)+' nm';
function areaOf(p){let s=0;for(let i=0;i<p.length;i++){const a=p[i],b=p[(i+1)%p.length];s+=(b[0]-a[0])*Math.PI/180*(2+Math.sin(a[1]*Math.PI/180)+Math.sin(b[1]*Math.PI/180));}return Math.abs(s*R*R/2);}
const fmtA=a=>(a/1e6).toFixed(a<1e8?2:0)+' km² · '+(a/2.58999e6).toFixed(a<1e8?2:0)+' mi²';
function setTool(t){tool=(tool===t&&t!=='CLEAR')?null:t;window.__tool=tool;pts=[];cur=null;
 bar.querySelectorAll('button').forEach(b=>b.classList.toggle('on',b.dataset.t===tool));
 hint.classList.toggle('hidden',!tool||['TIME','WATCH'].includes(tool));
 const H={RULER:'RULER: click points along a route. Press Enter or the tool again to finish.',AREA:'AREA: click polygon corners (3+). Press Enter to close and measure.',RANGE:'RANGE RINGS: click a coordinate to drop rings (radii set in the panel).',PIN:'PIN: click a coordinate to drop a target and add a note.'};
 hint.textContent=H[tool]||'';viewer.canvas.style.cursor=['RULER','AREA','RANGE','PIN'].includes(tool)?'crosshair':'';
 if(tool==='CLEAR'){ents.splice(0).forEach(e=>viewer.entities.remove(e));tool=null;window.__tool=null;bar.querySelector('[data-t=CLEAR]').classList.remove('on');}
 if(tool==='RANGE'||tool==='PIN')showPanel(tool);else if(tool==='TIME')showPanel('TIME');else if(tool==='WATCH')showPanel('WATCH');else panel.classList.add('hidden');
}
bar.onclick=e=>{if(e.target.dataset.t)setTool(e.target.dataset.t);};
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&(tool==='AREA'||tool==='RULER'))finish();if(e.key==='Escape'&&tool)setTool(tool);});
viewer.cesiumWidget.screenSpaceEventHandler.removeInputAction(C.ScreenSpaceEventType.LEFT_DOUBLE_CLICK);
// ----- rings -----
let radii=localStorage.gnc_rings||'50,100,250,500';
function rings(ll,rs){const c=C.Cartesian3.fromDegrees(ll[0],ll[1]);add({position:c,point:{pixelSize:6,color:C.Color.fromCssColorString('#8fb4c8')},label:{text:ll[1].toFixed(3)+', '+ll[0].toFixed(3),font:'11px monospace',pixelOffset:new C.Cartesian2(10,-12),fillColor:C.Color.WHITE,showBackground:true,backgroundColor:C.Color.BLACK.withAlpha(.6)}});
 for(const r of rs){add({position:c,ellipse:{semiMajorAxis:r*1000,semiMinorAxis:r*1000,material:C.Color.TRANSPARENT,outline:true,outlineColor:C.Color.fromCssColorString('#8fb4c8').withAlpha(.8),height:0,fill:false}});
  const p=C.Cartographic.fromCartesian(c);const dLat=r*1000/R;add({position:C.Cartesian3.fromRadians(p.longitude,p.latitude+dLat,0),label:{text:r+' km / '+(r/1.852).toFixed(0)+' nm',font:'10px monospace',fillColor:C.Color.fromCssColorString('#8fb4c8'),showBackground:true,backgroundColor:C.Color.BLACK.withAlpha(.6),disableDepthTestDistance:Number.POSITIVE_INFINITY}});}}
// ----- pins -----
let pins=JSON.parse(localStorage.gnc_pins||'[]');const pinEnts=[];
function drawPins(){pinEnts.splice(0).forEach(e=>viewer.entities.remove(e));for(const p of pins){const e=viewer.entities.add({position:C.Cartesian3.fromDegrees(p.lon,p.lat),point:{pixelSize:9,color:C.Color.fromCssColorString('#d9922e'),outlineColor:C.Color.WHITE,outlineWidth:1,disableDepthTestDistance:Number.POSITIVE_INFINITY},label:{text:p.name,font:'11px monospace',pixelOffset:new C.Cartesian2(12,-12),fillColor:C.Color.WHITE,showBackground:true,backgroundColor:C.Color.BLACK.withAlpha(.65),disableDepthTestDistance:Number.POSITIVE_INFINITY}});e._pin=p;pinEnts.push(e);}if(tool==='PIN')showPanel('PIN');}
function savePins(){localStorage.gnc_pins=JSON.stringify(pins);drawPins();}
// ----- map click -----
const hnd=new C.ScreenSpaceEventHandler(viewer.canvas);
function ground(pos){const c=viewer.camera.pickEllipsoid(pos,viewer.scene.globe.ellipsoid);return c?toLL(c):null;}
function finish(){if(tool==='RULER'&&pts.length>1){let d=0;for(let i=1;i<pts.length;i++)d+=geoDist(pts[i-1],pts[i]);const m=pts[pts.length-1];add({position:C.Cartesian3.fromDegrees(m[0],m[1]),label:{text:'TOTAL '+fmtD(d),font:'12px monospace',pixelOffset:new C.Cartesian2(12,-16),fillColor:C.Color.WHITE,showBackground:true,backgroundColor:C.Color.BLACK.withAlpha(.75),disableDepthTestDistance:Number.POSITIVE_INFINITY}});pts=[];cur=null;}
 else if(tool==='AREA'&&pts.length>2){const a=areaOf(pts);let per=0;for(let i=0;i<pts.length;i++)per+=geoDist(pts[i],pts[(i+1)%pts.length]);const cx=pts.reduce((s,p)=>s+p[0],0)/pts.length,cy=pts.reduce((s,p)=>s+p[1],0)/pts.length;
  add({polygon:{hierarchy:C.Cartesian3.fromDegreesArray(pts.flat()),material:C.Color.fromCssColorString('#8fb4c8').withAlpha(.18),outline:true,outlineColor:C.Color.fromCssColorString('#8fb4c8'),height:0},position:C.Cartesian3.fromDegrees(cx,cy),label:{text:'AREA '+fmtA(a)+'\nPERIM '+fmtD(per),font:'12px monospace',fillColor:C.Color.WHITE,showBackground:true,backgroundColor:C.Color.BLACK.withAlpha(.75),disableDepthTestDistance:Number.POSITIVE_INFINITY}});pts=[];cur=null;}}
hnd.setInputAction(m=>{
 if(!tool){const p=viewer.scene.pick(m.position);if(p&&p.id&&p.id._pin){const q=p.id._pin;X.openDossier({kind:'PINNED TARGET',title:q.name,lat:q.lat,lon:q.lon,t:q.t,source:'Operator pin (stored in this browser only)',pri:'ROUTINE',rows:[['NOTE',esc(q.note||'—')]],h:6e5});}return;}
 if(!['RULER','AREA','RANGE','PIN'].includes(tool))return;const g=ground(m.position);if(!g)return;
 if(tool==='RANGE'){const rs=radii.split(',').map(Number).filter(v=>v>0);rings(g,rs);return;}
 if(tool==='PIN'){const name=(prompt('Target name','TGT-'+(pins.length+1))||'').trim();if(!name)return;const note=prompt('Intel note (optional)','')||'';pins.push({id:Date.now(),name,note,lat:g[1],lon:g[0],t:Date.now()});savePins();return;}
 pts.push(g);add({position:C.Cartesian3.fromDegrees(g[0],g[1]),point:{pixelSize:6,color:C.Color.fromCssColorString('#d9922e')}});
 if(tool==='RULER'&&pts.length>1){const a=pts[pts.length-2];add({polyline:{positions:C.Cartesian3.fromDegreesArray([a[0],a[1],g[0],g[1]]),width:2,arcType:C.ArcType.GEODESIC,material:C.Color.fromCssColorString('#d9922e'),clampToGround:false},position:C.Cartesian3.fromDegrees((a[0]+g[0])/2,(a[1]+g[1])/2),label:{text:fmtD(geoDist(a,g)),font:'11px monospace',fillColor:C.Color.WHITE,showBackground:true,backgroundColor:C.Color.BLACK.withAlpha(.7),disableDepthTestDistance:Number.POSITIVE_INFINITY}});}
},C.ScreenSpaceEventType.LEFT_CLICK);
// ----- panel -----
function showPanel(k){panel.classList.remove('hidden');
 if(k==='RANGE')panel.innerHTML=`<h4>RANGE RINGS</h4><label>Radii (km, comma separated)<input id="rr" value="${esc(radii)}"></label><div class="sm">Click the map to drop rings on any coordinate.</div>`;
 if(k==='PIN')panel.innerHTML=`<h4>TARGETS (${pins.length})</h4><div class="sm">Click the map to drop a pin. Saved locally in this browser.</div>${pins.map(p=>`<div class="row"><a data-fly="${p.id}">${esc(p.name)}</a><span>${p.lat.toFixed(3)}, ${p.lon.toFixed(3)}</span><button data-del="${p.id}">✕</button></div>`).join('')}${pins.length?'<button id="pinexp">EXPORT TARGETS JSON</button>':''}`;
 if(k==='TIME'){setTimeout(applyTime,0);}
 if(k==='TIME')panel.innerHTML=`<h4>EVENT TIMELINE</h4><div class="seg2" id="tw">${['1H','6H','24H','7D','ALL'].map(w=>`<button data-w="${w}" class="${w===tw?'on':''}">${w}</button>`).join('')}</div><button id="replay">▶ REPLAY WINDOW</button><div class="sm" id="twinfo"></div><div class="sm">Filters news, GDELT, quakes and EONET by event time. Feeds only hold what the sources serve (news about 72 h, quakes about 2 days, EONET open events), so 7D shows no more than that.</div>`;
 if(k==='WATCH')panel.innerHTML=`<h4>WATCHLIST / ALERTS</h4><div class="row"><input id="wk" placeholder="keyword or place (e.g. NATO, oil, cyber)"><button id="wadd">ADD</button></div><div id="wl">${wl.map(w=>`<span class="chip">${esc(w)}<b data-wdel="${esc(w)}">✕</b></span>`).join('')}</div><label class="sm"><input type="checkbox" id="wsnd" ${snd?'checked':''}> sound</label><h4>ALERTS (${alerts.length})</h4><div id="al">${alerts.slice(0,30).map((a,i)=>`<div class="row"><a data-al="${i}">${esc(a.title.slice(0,70))}</a><span>${esc(a.kw)}</span></div>`).join('')||'<div class="sm">No matches yet. Matching runs on each feed refresh.</div>'}</div>`;
}
panel.addEventListener('input',e=>{if(e.target.id==='rr'){radii=e.target.value;localStorage.gnc_rings=radii;}});
panel.addEventListener('click',e=>{const t=e.target;
 if(t.dataset.fly){const p=pins.find(x=>x.id==t.dataset.fly);viewer.camera.flyTo({destination:C.Cartesian3.fromDegrees(p.lon,p.lat,4e5),duration:1.5});}
 if(t.dataset.del){pins=pins.filter(x=>x.id!=t.dataset.del);savePins();}
 if(t.id==='pinexp')dl('targets.json',JSON.stringify(pins,null,2),'application/json');
 if(t.dataset.w){tw=t.dataset.w;showPanel('TIME');applyTime();}
 if(t.id==='replay')replay();
 if(t.id==='wadd'){const v=$('wk').value.trim();if(v&&!wl.includes(v)){wl.push(v);localStorage.gnc_wl=JSON.stringify(wl);seen.clear();showPanel('WATCH');}}
 if(t.dataset.wdel){wl=wl.filter(w=>w!==t.dataset.wdel);localStorage.gnc_wl=JSON.stringify(wl);showPanel('WATCH');}
 if(t.id==='wsnd'){snd=t.checked;localStorage.gnc_snd=snd?'1':'';}
 if(t.dataset.al){const a=alerts[+t.dataset.al];if(a&&a.open)a.open();}
});
// ----- timeline -----
let tw='ALL';const WMS={'1H':36e5,'6H':216e5,'24H':864e5,'7D':6048e5,ALL:1e15};let cutoffMax=null;
function applyTime(){const now=Date.now();const lo=now-WMS[tw];let shown=0,total=0;
 for(const k of ['news','gdelt','quakes','eonet']){const pc=L[k].pts;for(let i=0;i<pc.length;i++){const p=pc.get(i);const t=p.id&&p.id.d&&p.id.d.t;total++;const ok=!t||(t>=lo&&(cutoffMax==null||t<=cutoffMax));p.show=state[k]&&ok;if(p.show)shown++;}}
 const i=$('twinfo');if(i)i.textContent=shown+' of '+total+' events in window '+tw;}
let rp=null;function replay(){if(rp){clearInterval(rp);rp=null;cutoffMax=null;applyTime();return;}const now=Date.now(),lo=tw==='ALL'?now-864e5:now-WMS[tw];let s=0;rp=setInterval(()=>{s+=1/80;cutoffMax=lo+(now-lo)*s;if(s>=1){clearInterval(rp);rp=null;cutoffMax=null;}applyTime();},250);}
X.applyTime=applyTime;window.__applyTime=applyTime;
// ----- watchlist -----
let wl=JSON.parse(localStorage.gnc_wl||'[]'),snd=!!localStorage.gnc_snd,alerts=[];const seen=new Set(JSON.parse(sessionStorage.gnc_seen||'[]'));let first=true;
function beep(){try{const a=new (window.AudioContext||window.webkitAudioContext)();const o=a.createOscillator(),g=a.createGain();o.frequency.value=880;g.gain.value=.08;o.connect(g);g.connect(a.destination);o.start();o.stop(a.currentTime+.18);}catch(e){}}
window.__kitCheck=items=>{if(!wl.length)return;for(const it of items){const id=it.kind+':'+it.id;if(seen.has(id))continue;seen.add(id);const txt=(it.title||'').toLowerCase();const kw=wl.find(w=>txt.includes(w.toLowerCase()));if(!kw)continue;
  if(Date.now()-(it.t||0)>6*36e5)continue;alerts.unshift({title:it.title,kw,t:it.t,open:it.open});toastEl.innerHTML=`<b>WATCH · ${esc(kw)}</b><br>${esc(it.title.slice(0,110))}`;toastEl.classList.add('on');setTimeout(()=>toastEl.classList.remove('on'),7000);if(snd)beep();}
 sessionStorage.gnc_seen=JSON.stringify([...seen].slice(-3000));if(tool==='WATCH')showPanel('WATCH');};
// ----- export -----
function dl(name,txt,type){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([txt],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);}
document.addEventListener('click',e=>{const o=X.cur();if(!o)return;
 if(e.target.id==='dexj'){dl('intel-brief-'+Date.now()+'.json',JSON.stringify({generated:new Date().toISOString(),...o,mgrs:window.__mgrs(o.lat,o.lon)},null,2),'application/json');}
 if(e.target.id==='dexh'){const rows=o.rows.map(r=>`<tr><th>${esc(r[0])}</th><td>${r[1]}</td></tr>`).join('');dl('intel-brief-'+Date.now()+'.html',`<!doctype html><meta charset="utf-8"><title>Intel Brief</title><style>body{font:14px monospace;background:#0a0c0e;color:#c9d1d9;max-width:720px;margin:30px auto}th{text-align:left;color:#7d8791;padding:4px 12px 4px 0}h1{font-size:18px}</style><h1>${esc(o.title)}</h1><p>${esc(o.kind)} · PRIORITY ${esc(o.pri)}</p><table><tr><th>COORDINATES</th><td>${o.lat.toFixed(5)}, ${o.lon.toFixed(5)} · MGRS ${window.__mgrs(o.lat,o.lon)}</td></tr><tr><th>TIME (UTC)</th><td>${o.t?new Date(o.t).toISOString():'—'}</td></tr><tr><th>SOURCE</th><td>${esc(o.source)}</td></tr>${rows}<tr><th>LINK</th><td>${esc(o.link||'—')}</td></tr></table><p>${esc(o.sum||'')}</p><p style="color:#7d8791">${esc(o.note||'')}</p><p style="color:#7d8791">Generated ${new Date().toISOString()} · Global OSINT Command Center</p>`,'text/html');}});
drawPins();
                  }
