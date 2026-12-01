'use strict';
// Live OSINT data layers. Everything is fetched from real public APIs; status is tracked per source.
const https=require('https'),zlib=require('zlib');
const S={}; // source status
function rec(name,ok,ms,extra={}){S[name]={ok,ms,at:Date.now(),...extra,err:ok?undefined:extra.err};}
function get(url,timeout=10000,redirects=3){return new Promise((res,rej)=>{
  const t0=Date.now();
  const req=https.get(url,{headers:{'User-Agent':'Mozilla/5.0 (compatible; OSINTCommandCenter/1.0)','Accept':'application/json,*/*','Accept-Encoding':'gzip'},timeout},r=>{
    if([301,302,307,308].includes(r.statusCode)&&r.headers.location&&redirects>0){r.resume();return res(get(new URL(r.headers.location,url).href,timeout,redirects-1));}
    if(r.statusCode!==200){r.resume();return rej(new Error('HTTP '+r.statusCode));}
    let s=r;if(r.headers['content-encoding']==='gzip')s=r.pipe(zlib.createGunzip());
    const ch=[];s.on('data',c=>ch.push(c));s.on('end',()=>res({text:Buffer.concat(ch).toString('utf8'),ms:Date.now()-t0}));s.on('error',rej);
  });req.on('timeout',()=>req.destroy(new Error('timeout')));req.on('error',rej);});}
async function getJSON(name,url,timeout){try{const r=await get(url,timeout);const j=JSON.parse(r.text);return {j,ms:r.ms};}catch(e){rec(name,false,null,{err:String(e.message)});throw e;}}

// ---------- seismic (USGS) ----------
let quakes=[];
async function refreshQuakes(){try{const {j,ms}=await getJSON('usgs','https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson');
  quakes=j.features.map(f=>({id:f.id,mag:f.properties.mag,place:f.properties.place,t:f.properties.time,lon:f.geometry.coordinates[0],lat:f.geometry.coordinates[1],depth:f.geometry.coordinates[2],alert:f.properties.alert,tsunami:f.properties.tsunami,url:f.properties.url,felt:f.properties.felt,sig:f.properties.sig}));rec('usgs',true,ms,{count:quakes.length});}catch(e){}}
// ---------- NASA EONET ----------
let eonet=[];
async function refreshEonet(){try{const {j,ms}=await getJSON('eonet','https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=300',15000);
  eonet=j.events.map(e=>{const g=e.geometry[e.geometry.length-1];let c=g.coordinates;if(g.type==='Polygon')c=c[0][0];if(!Array.isArray(c)||typeof c[0]!=='number')return null;
    return {id:e.id,title:e.title,cat:(e.categories[0]||{}).title||'Event',catId:(e.categories[0]||{}).id,t:Date.parse(g.date),lon:c[0],lat:c[1],mag:g.magnitudeValue,magUnit:g.magnitudeUnit,url:(e.sources[0]||{}).url||e.link};}).filter(Boolean);
  rec('eonet',true,ms,{count:eonet.length});}catch(e){}}
// ---------- satellites (CelesTrak OMM JSON) ----------
const GROUPS=['stations','visual','weather','gps-ops','galileo','beidou','glo-ops','resource','science','military','geo'];
let sats=[],satsAt=0;
const KEEP=['OBJECT_NAME','OBJECT_ID','EPOCH','MEAN_MOTION','ECCENTRICITY','INCLINATION','RA_OF_ASC_NODE','ARG_OF_PERICENTER','MEAN_ANOMALY','EPHEMERIS_TYPE','CLASSIFICATION_TYPE','NORAD_CAT_ID','ELEMENT_SET_NO','REV_AT_EPOCH','BSTAR','MEAN_MOTION_DOT','MEAN_MOTION_DDOT'];
async function refreshSats(){
  const map=new Map();let okG=0,t0=Date.now();
  for(const g of GROUPS){try{const r=await get('https://celestrak.org/NORAD/elements/gp.php?GROUP='+g+'&FORMAT=json',45000);const arr=JSON.parse(r.text);okG++;
    for(const o of arr){if(map.has(o.NORAD_CAT_ID)){map.get(o.NORAD_CAT_ID).g.push(g);continue;}const x={};for(const k of KEEP)x[k]=o[k];x.g=[g];map.set(o.NORAD_CAT_ID,x);}}catch(e){S['celestrak:'+g]={ok:false,err:String(e.message),at:Date.now()};}
    await new Promise(r=>setTimeout(r,600));}
  if(map.size){sats=[...map.values()];satsAt=Date.now();rec('celestrak',true,Date.now()-t0,{count:sats.length,groups:okG+'/'+GROUPS.length});}
  else rec('celestrak',false,null,{err:'no groups returned'});
}
// ---------- flights ----------
function normOS(s){return {id:s[0],callsign:(s[1]||'').trim(),country:s[2],lon:s[5],lat:s[6],alt:s[13]??s[7],gs:s[9],track:s[10],vr:s[11],ground:!!s[8],t:(s[4]||0)*1000,src:'OpenSky'};}
function normAdsb(a,src){if(typeof a.lat!=='number'||typeof a.lon!=='number')return null;const g=a.alt_baro==='ground';
  return {id:a.hex,callsign:(a.flight||'').trim(),reg:a.r,type:a.t,lon:a.lon,lat:a.lat,alt:g?0:(typeof a.alt_baro==='number'?a.alt_baro*0.3048:null),gs:typeof a.gs==='number'?a.gs*0.514444:null,track:a.track,vr:typeof a.baro_rate==='number'?a.baro_rate*0.00508:null,ground:g,mil:!!(a.dbFlags&1),squawk:a.squawk,t:Date.now()-((a.seen||0)*1000),src};}

async function adsbPoint(lat,lon,nm,to=9000){
  if(Date.now()>(adsbLolDown||0)){try{const r=await getJSON('adsb.lol',`https://api.adsb.lol/v2/point/${lat}/${lon}/${nm}`,to);return {...r,prov:'adsb.lol'};}catch(e){adsbLolDown=Date.now()+90e3;}}
  const r=await getJSON('adsb.fi',`https://opendata.adsb.fi/api/v2/lat/${lat}/lon/${lon}/dist/${nm}`,to);return {...r,prov:'adsb.fi'};
}
let adsbLolDown=0;
let osFailUntil=0;
const fcache=new Map();
async function flightsView(q){
  const lamin=+q.lamin,lomin=+q.lomin,lamax=+q.lamax,lomax=+q.lomax;
  if([lamin,lomin,lamax,lomax].some(isNaN))throw new Error('bbox required');
  const key=[lamin,lomin,lamax,lomax].map(v=>Math.round(v*2)/2).join(',');const c=fcache.get(key);if(c&&Date.now()-c.at<12000)return c.v;
  let out=null;
  if(Date.now()>osFailUntil&&(lamax-lamin)<=20&&(lomax-lomin)<=30){
    try{const r=await get(`https://opensky-network.org/api/states/all?lamin=${lamin}&lomin=${lomin}&lamax=${lamax}&lomax=${lomax}`,6000);const j=JSON.parse(r.text);
      out={provider:'OpenSky Network',ms:r.ms,ac:(j.states||[]).map(normOS).filter(a=>a.lat!=null&&a.lon!=null)};rec('opensky',true,r.ms,{count:out.ac.length});}
    catch(e){osFailUntil=Date.now()+5*60e3;rec('opensky',false,null,{err:String(e.message)+' (cloud IP blocked/rate-limited; using ADS-B fallback)'});}
  }
  if(!out){
    const lat=(lamin+lamax)/2,lon=(lomin+lomax)/2;const nm=Math.min(250,Math.max(30,Math.hypot((lamax-lamin)*60,(lomax-lomin)*60*Math.cos(lat*Math.PI/180))/2));
    const r=await adsbPoint(lat.toFixed(3),lon.toFixed(3),Math.round(nm));
    out={provider:r.prov+' (ADS-B)',ms:r.ms,ac:(r.j.ac||r.j.aircraft||[]).map(a=>normAdsb(a,r.prov)).filter(Boolean)};rec(r.prov,true,r.ms,{count:out.ac.length});
  }
  fcache.set(key,{at:Date.now(),v:out});if(fcache.size>60)fcache.delete(fcache.keys().next().value);return out;
}
const HUBS=[[51,0],[50,10],[40,-74],[34,-118],[41,-88],[33,-84],[25,55],[35,139],[31,121],[1,104],[28,77],[-34,151],[-23,-46],[55,37],[38,24],[30,31],[48,-123],[19,-99],[39,116],[37,127]];
let hubAc=new Map(),mil=[],hubI=0,milAt=0,flightMeta={};
async function refreshHubs(){
  // 4 hubs per cycle, full rotation every ~5 cycles
  for(let k=0;k<4;k++){const h=HUBS[hubI++%HUBS.length];try{const r=await adsbPoint(h[0],h[1],250);
    for(const a of r.j.ac||r.j.aircraft||[]){const n=normAdsb(a,r.prov);if(n)hubAc.set(n.id,n);}rec(r.prov,true,r.ms,{count:hubAc.size});}catch(e){}}
  const cut=Date.now()-120e3;for(const [k,v] of hubAc)if(v.t<cut)hubAc.delete(k);
}
async function refreshMil(){try{const r=await getJSON('adsb.lol-mil','https://api.adsb.lol/v2/mil',15000);mil=(r.j.ac||[]).map(a=>normAdsb(a,'adsb.lol/mil')).filter(Boolean).map(a=>({...a,mil:true}));milAt=Date.now();rec('adsb.lol-mil',true,r.ms,{count:mil.length});}catch(e){}}
// ---------- markets ----------
const SYMS=[['CL=F','WTI Crude','oil'],['BZ=F','Brent Crude','oil'],['NG=F','Natural Gas','oil'],['GC=F','Gold','metal'],['SI=F','Silver','metal'],['HG=F','Copper','metal'],
 ['^GSPC','S&P 500','index'],['^DJI','Dow Jones','index'],['^IXIC','Nasdaq','index'],['^FTSE','FTSE 100','index'],['^GDAXI','DAX','index'],['^N225','Nikkei 225','index'],['^HSI','Hang Seng','index'],['^VIX','VIX','index'],
 ['EURUSD=X','EUR/USD','fx'],['GBPUSD=X','GBP/USD','fx'],['USDJPY=X','USD/JPY','fx'],['USDCNY=X','USD/CNY','fx'],['USDRUB=X','USD/RUB','fx'],['USDTRY=X','USD/TRY','fx'],['DX-Y.NYB','US Dollar Index','fx'],['BTC-USD','Bitcoin','crypto']];
let markets=[],mktAt=0;
async function yq(sym){const r=await get('https://query1.finance.yahoo.com/v8/finance/chart/'+encodeURIComponent(sym)+'?range=1d&interval=5m',9000);const m=JSON.parse(r.text).chart.result[0];const meta=m.meta;
  const closes=(m.indicators.quote[0].close||[]).filter(v=>v!=null);return {price:meta.regularMarketPrice,prev:meta.chartPreviousClose??meta.previousClose,t:(meta.regularMarketTime||0)*1000,spark:closes.slice(-48),cur:meta.currency,ms:r.ms};}
async function refreshMarkets(){
  const t0=Date.now();const res=await Promise.allSettled(SYMS.map(s=>yq(s[0])));let ok=0;const rows=[];
  res.forEach((r,i)=>{const [sym,name,cls]=SYMS[i];if(r.status==='fulfilled'&&r.value.price!=null){ok++;const v=r.value;rows.push({sym,name,cls,price:v.price,prev:v.prev,chg:v.prev?(v.price-v.prev)/v.prev*100:null,t:v.t,spark:v.spark,src:'Yahoo Finance'});}else rows.push({sym,name,cls,err:r.reason?String(r.reason.message):'no price'});});
  // fallbacks for failed rows
  const need=n=>rows.find(r=>r.sym===n&&r.err);
  try{if(need('GC=F')){const r=await get('https://api.gold-api.com/price/XAU',6000);const j=JSON.parse(r.text);Object.assign(need('GC=F'),{err:undefined,price:j.price,src:'gold-api.com (spot XAU)',t:Date.parse(j.updatedAt)});}}catch(e){}
  try{if(need('SI=F')){const r=await get('https://api.gold-api.com/price/XAG',6000);const j=JSON.parse(r.text);Object.assign(need('SI=F'),{err:undefined,price:j.price,src:'gold-api.com (spot XAG)',t:Date.parse(j.updatedAt)});}}catch(e){}
  try{if(need('BTC-USD')){const r=await get('https://api.coinbase.com/v2/prices/BTC-USD/spot',6000);Object.assign(need('BTC-USD'),{err:undefined,price:+JSON.parse(r.text).data.amount,src:'Coinbase',t:Date.now()});}}catch(e){}
  try{if(rows.some(r=>r.cls==='fx'&&r.err)){const r=await get('https://open.er-api.com/v6/latest/USD',6000);const R=JSON.parse(r.text).rates;const fx={'EURUSD=X':1/R.EUR,'GBPUSD=X':1/R.GBP,'USDJPY=X':R.JPY,'USDCNY=X':R.CNY,'USDRUB=X':R.RUB,'USDTRY=X':R.TRY};for(const row of rows)if(row.err&&fx[row.sym])Object.assign(row,{err:undefined,price:fx[row.sym],src:'open.er-api.com',t:Date.now()});}}catch(e){}
  markets=rows;mktAt=Date.now();const good=rows.filter(r=>!r.err).length;rec('markets',good>0,Date.now()-t0,{count:good+'/'+rows.length,err:good?undefined:'no quotes'});
}
// ---------- GDELT DOC ----------
let gdelt=[];
async function refreshGdelt(){try{const q=encodeURIComponent('(war OR conflict OR military OR missile OR sanctions OR coup OR terrorism) sourcelang:eng');
  const {j,ms}=await getJSON('gdelt',`https://api.gdeltproject.org/api/v2/doc/doc?query=${q}&mode=artlist&maxrecords=120&format=json&timespan=2h&sort=datedesc`,20000);
  gdelt=(j.articles||[]).map(a=>({title:a.title,link:a.url,domain:a.domain,country:a.sourcecountry,t:Date.parse(a.seendate.replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/,'$1-$2-$3T$4:$5:$6Z')),lang:a.language})).map(a=>({...a,loc:(()=>{const l=locFn(a.title);return l?{name:l.name,lat:l.lat,lon:l.lon}:null;})()}));rec('gdelt',true,ms,{count:gdelt.length});}catch(e){}}

let locFn=()=>null;
function start(o={}){if(o.locate)locFn=o.locate;
  const sched=(fn,ms,delay=0)=>{setTimeout(()=>{fn().catch(()=>{});setInterval(()=>fn().catch(()=>{}),ms);},delay);};
  sched(refreshQuakes,60e3,500);sched(refreshEonet,10*60e3,1500);sched(refreshSats,3*3600e3,3000);sched(refreshMil,20e3,2500);sched(refreshHubs,30e3,4000);sched(refreshMarkets,60e3,2000);sched(refreshGdelt,10*60e3,6000);
}
const json=(res,o,code=200)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(o));};
async function handle(req,res,u,extra){
  const p=u.pathname;if(!p.startsWith('/api/osint/'))return false;
  const q=Object.fromEntries(u.searchParams);
  try{
    if(p==='/api/osint/quakes')return json(res,{at:Date.now(),items:quakes}),true;
    if(p==='/api/osint/eonet')return json(res,{at:Date.now(),items:eonet}),true;
    if(p==='/api/osint/sats')return json(res,{at:satsAt,items:sats}),true;
    if(p==='/api/osint/markets')return json(res,{at:mktAt,items:markets}),true;
    if(p==='/api/osint/gdelt')return json(res,{at:Date.now(),items:gdelt}),true;
    if(p==='/api/osint/flights/global'){const all=new Map(hubAc);for(const m of mil)all.set(m.id,m);return json(res,{at:Date.now(),provider:'adsb.lol (ADS-B) hub grid + military',ac:[...all.values()]}),true;}
    if(p==='/api/osint/flights'){const r=await flightsView(q);return json(res,{at:Date.now(),...r}),true;}
    if(p==='/api/osint/status'){return json(res,{now:Date.now(),sources:S,feeds:extra.feedStatus()}),true;}
  }catch(e){return json(res,{error:String(e.message),ac:[],items:[],provider:'unavailable'},200),true;}
  return json(res,{error:'not found'},404),true;
}
module.exports={start,handle};
