'use strict';
const http=require('http'),https=require('https'),fs=require('fs'),path=require('path'),crypto=require('crypto'),zlib=require('zlib');
const FEEDS=require('./feeds'),{locate}=require('./geo'),OSINT=require('./osint');
const PORT=process.env.PORT||3000;
const AUTH_USER=process.env.AUTH_USER||'';
const AUTH_SALT=process.env.AUTH_SALT||'';
const AUTH_HASH=process.env.AUTH_HASH||'';
const SECRET=process.env.SESSION_SECRET||crypto.randomBytes(32).toString('hex');
const PUB=path.join(__dirname,'public');
const REFRESH_MS=120000;

// ---------- feed fetching / parsing ----------
function get(url,redirects=4){return new Promise((res,rej)=>{
  const u=new URL(url);const lib=u.protocol==='https:'?https:http;
  const req=lib.get(url,{headers:{'User-Agent':'Mozilla/5.0 (compatible; GlobalLiveNewsCommandCenter/1.0)','Accept':'application/rss+xml, application/atom+xml, application/xml, application/json, */*','Accept-Encoding':'gzip'},timeout:12000},r=>{
    if([301,302,303,307,308].includes(r.statusCode)&&r.headers.location&&redirects>0){r.resume();return res(get(new URL(r.headers.location,url).href,redirects-1));}
    if(r.statusCode!==200){r.resume();return rej(new Error('HTTP '+r.statusCode));}
    let s=r; if(r.headers['content-encoding']==='gzip')s=r.pipe(zlib.createGunzip());
    const ch=[];s.on('data',c=>ch.push(c));s.on('end',()=>res(Buffer.concat(ch).toString('utf8')));s.on('error',rej);
  });req.on('timeout',()=>req.destroy(new Error('timeout')));req.on('error',rej);});}
const ent={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',hellip:'…',ndash:'–',mdash:'—',rsquo:'’',lsquo:'‘',ldquo:'“',rdquo:'”'};
function dec(s){return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,(m,e)=>{if(e[0]==='#'){try{return String.fromCodePoint(e[1]==='x'||e[1]==='X'?parseInt(e.slice(2),16):parseInt(e.slice(1),10));}catch{return ''}}return ent[e.toLowerCase()]??m;});}
function clean(s){if(!s)return '';s=s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1');s=dec(s);s=s.replace(/<[^>]+>/g,' ');s=dec(s);return s.replace(/\s+/g,' ').trim();}
function tag(x,n){const m=x.match(new RegExp('<'+n+'(?:\\s[^>]*)?>([\\s\\S]*?)</'+n+'>','i'));return m?m[1]:'';}
function parseFeed(xml){
  const items=[];
  const blocks=xml.match(/<item[\s>][\s\S]*?<\/item>|<entry[\s>][\s\S]*?<\/entry>/gi)||[];
  for(const b of blocks){
    const title=clean(tag(b,'title'));
    let link=clean(tag(b,'link'));
    if(!link){const m=b.match(/<link[^>]+href=["']([^"']+)["']/i);link=m?dec(m[1]):'';}
    if(!link){link=clean(tag(b,'guid'));}
    const desc=clean(tag(b,'description')||tag(b,'summary')||tag(b,'content:encoded')||tag(b,'content'));
    const d=tag(b,'pubDate')||tag(b,'dc:date')||tag(b,'published')||tag(b,'updated');
    const t=Date.parse(clean(d));
    if(!title||!/^https?:/.test(link))continue;
    items.push({title,link,desc,t:isNaN(t)?null:t});
  }
  return items;
}
const KW={
 geo:/\b(war|wars|missile|missiles|strike|strikes|airstrike|troops|military|army|nato|sanction|sanctions|ceasefire|cease-fire|invasion|border|summit|diplomat|diplomatic|treaty|president|prime minister|parliament|election|elections|embassy|un security council|kremlin|pentagon|hamas|hezbollah|houthi|drone|nuclear|terror|attack|coup|protest|minister|foreign|defen[cs]e|conflict|hostage|refugee|migrants)\b|πόλεμ|στρατ|κυρώσεις|διπλωμα|εκλογ|ΝΑΤΟ|πυραύλ|σύνορα/i,
 eco:/\b(econom|inflation|stocks?|markets?|shares|bank|banks|central bank|fed|ecb|interest rate|rates|gdp|trade|tariff|tariffs|oil|gas|crude|bond|bonds|currency|dollar|euro|recession|jobs|unemployment|earnings|profit|ipo|merger|billion|trillion|budget|debt|invest|imf|opec|bitcoin|crypto)\b|οικονομ|πληθωρισμ|χρηματιστ|τράπεζ|αγορές|ΑΕΠ|επιτόκι|φόρο/i,
 tech:/\b(ai|a\.i\.|artificial intelligence|openai|google|apple|microsoft|nvidia|meta|tesla|spacex|chip|chips|semiconductor|software|cyber|hack|hacker|ransomware|data breach|robot|quantum|startup|app|smartphone|iphone|android|internet|satellite|nasa|rocket|launch|space|science|scientists|research|algorithm|cloud|openai|chatgpt|llm)\b|τεχνητή νοημοσύνη|κυβερνο|τεχνολογ/i,
 brk:/\b(breaking|just in|urgent|live updates?|live:|developing|flash)\b|έκτακτο|έκτακτη|τώρα:|live:/i
};
function classify(it,src){
  const text=it.title+' '+it.desc.slice(0,300);const cats=new Set(src.cat);
  if(KW.geo.test(text))cats.add('geo');
  if(KW.eco.test(text))cats.add('economy');
  if(KW.tech.test(text))cats.add('tech');
  if(!cats.size)cats.add('world');
  cats.add('world');
  if(src.cat[0]==='economy'&&!KW.geo.test(text))cats.delete('world');
  if(src.cat[0]==='tech'&&!KW.geo.test(text))cats.delete('world');
  const flags={brk:KW.brk.test(it.title)};
  return {cats:[...cats],brk:flags.brk};
}
// ---------- store ----------
let items=[];let status={started:Date.now(),lastRefresh:null,refreshCount:0,feeds:{}};let quakes=[];
async function refreshFeeds(){
  const results=await Promise.all(FEEDS.map(async f=>{
    try{const xml=await get(f.url);const arr=parseFeed(xml).slice(0,40);status.feeds[f.id]={name:f.name,ok:true,count:arr.length,at:Date.now()};return arr.map(it=>({...it,src:f}));}
    catch(e){status.feeds[f.id]={name:f.name,ok:false,err:String(e.message),at:Date.now(),count:status.feeds[f.id]?.count||0};return [];}
  }));
  const seen=new Map();const now=Date.now();
  for(const arr of results)for(const it of arr){
    const key=it.link.replace(/[?#].*$/,'');
    if(seen.has(key))continue;
    const t=it.t&&it.t<=now+3600e3?it.t:(it.t?now:now);
    if(now-t>72*3600e3)continue;
    const text=it.title+'. '+it.desc;
    let loc=locate(it.title)||locate(text);let approx=false;
    
    const c=classify(it,it.src);
    seen.set(key,{id:crypto.createHash('sha1').update(key).digest('hex').slice(0,12),title:it.title,summary:it.desc.length>320?it.desc.slice(0,317).replace(/\s+\S*$/,'')+'…':it.desc,link:it.link,source:it.src.name,srcId:it.src.id,lang:it.src.lang||'en',t,cats:c.cats,brk:c.brk,loc:loc?{name:loc.name,lat:loc.lat,lon:loc.lon,approx}:null});
  }
  // quakes as items
  const q=quakes.map(x=>({...x}));
  for(const x of q)seen.set('quake'+x.id,x);
  items=[...seen.values()].sort((a,b)=>b.t-a.t);
  status.lastRefresh=Date.now();status.refreshCount++;
  const ok=Object.values(status.feeds).filter(f=>f.ok).length;
  console.log(new Date().toISOString(),'refresh',items.length,'items',ok+'/'+FEEDS.length,'feeds ok');
}
async function refreshQuakes(){
  try{
    const j=JSON.parse(await get('https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson'));
    quakes=j.features.map(f=>({id:f.id,title:'Σεισμός M'+f.properties.mag.toFixed(1)+' — '+f.properties.place,summary:'Σεισμός μεγέθους '+f.properties.mag.toFixed(1)+', βάθος '+Math.round(f.geometry.coordinates[2])+' χλμ. Δεδομένα: USGS Earthquake Hazards Program.',link:f.properties.url,source:'USGS Earthquakes',srcId:'usgs',lang:'el',t:f.properties.time,cats:['world','brk-quake'],brk:f.properties.mag>=6,quake:true,mag:f.properties.mag,loc:{name:f.properties.place,lat:f.geometry.coordinates[1],lon:f.geometry.coordinates[0],approx:false}}));
    status.feeds.usgs={name:'USGS Earthquakes',ok:true,count:quakes.length,at:Date.now()};
  }catch(e){status.feeds.usgs={name:'USGS Earthquakes',ok:false,err:String(e.message),at:Date.now(),count:0};}
}
async function cycle(){try{await refreshQuakes();await refreshFeeds();}catch(e){console.error('cycle',e);}}
cycle();setInterval(cycle,REFRESH_MS);OSINT.start({locate});

// ---------- auth ----------
const sign=v=>crypto.createHmac('sha256',SECRET).update(v).digest('hex');
function makeSession(user){const exp=Date.now()+12*3600e3;const p=Buffer.from(JSON.stringify({u:user,e:exp})).toString('base64url');return p+'.'+sign(p);}
function checkSession(req){
  const m=(req.headers.cookie||'').match(/(?:^|;\s*)gnc=([^;]+)/);if(!m)return null;
  const [p,s]=m[1].split('.');if(!p||!s)return null;
  const a=Buffer.from(sign(p)),b=Buffer.from(s);if(a.length!==b.length||!crypto.timingSafeEqual(a,b))return null;
  try{const d=JSON.parse(Buffer.from(p,'base64url').toString());return d.e>Date.now()?d.u:null;}catch{return null;}
}
const attempts=new Map();
function limited(ip){const n=Date.now();const a=(attempts.get(ip)||[]).filter(t=>n-t<15*60e3);attempts.set(ip,a);return a.length>=8;}
function verify(user,pw){
  if(!AUTH_HASH||!AUTH_SALT||!AUTH_USER)return false;
  const h=crypto.scryptSync(String(pw),AUTH_SALT,64);const e=Buffer.from(AUTH_HASH,'hex');
  const uok=crypto.timingSafeEqual(crypto.createHash('sha256').update(String(user)).digest(),crypto.createHash('sha256').update(AUTH_USER).digest());
  return h.length===e.length&&crypto.timingSafeEqual(h,e)&&uok;
}
// ---------- http ----------
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.jpg':'image/jpeg','.png':'image/png','.svg':'image/svg+xml','.json':'application/json','.ico':'image/x-icon'};
const PUBLIC_FILES=new Set(['/login.html','/login.js','/login.css']);
function send(res,code,body,type='application/json; charset=utf-8',extra={}){res.writeHead(code,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',...extra});res.end(body);}
function serveFile(req,res,rel,cache){
  const f=path.join(PUB,path.normalize(rel).replace(/^(\.\.[\/\\])+/,''));
  if(!f.startsWith(PUB)||!fs.existsSync(f)||fs.statSync(f).isDirectory())return send(res,404,'Not found','text/plain');
  const ext=path.extname(f);const buf=fs.readFileSync(f);
  const h={'Content-Type':MIME[ext]||'application/octet-stream','Cache-Control':cache?'private, max-age=86400':'no-store','X-Content-Type-Options':'nosniff'};
  if(/\.(js|css|html|json)$/.test(ext)&&(req.headers['accept-encoding']||'').includes('gzip')){h['Content-Encoding']='gzip';res.writeHead(200,h);return res.end(zlib.gzipSync(buf));}
  res.writeHead(200,h);res.end(buf);
}
http.createServer((req,res)=>{
  const u=new URL(req.url,'http://x');const p=u.pathname;
  const user=checkSession(req);
  if(p==='/favicon.ico')return send(res,204,'','image/x-icon');
  if(p==='/healthz')return send(res,200,'ok','text/plain');
  if(p==='/api/login'&&req.method==='POST'){
    const ip=(req.headers['x-forwarded-for']||req.socket.remoteAddress||'').split(',')[0].trim();
    if(limited(ip))return send(res,429,JSON.stringify({error:'Πολλές προσπάθειες. Δοκίμασε ξανά σε λίγα λεπτά.'}));
    let body='';req.on('data',c=>{body+=c;if(body.length>4096)req.destroy();});
    req.on('end',()=>{
      let d={};try{d=JSON.parse(body);}catch{}
      setTimeout(()=>{
        if(verify(d.username||'',d.password||'')){
          return send(res,200,JSON.stringify({ok:true}),'application/json',{'Set-Cookie':'gnc='+makeSession(AUTH_USER)+'; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=43200'});
        }
        attempts.get(ip)?attempts.get(ip).push(Date.now()):attempts.set(ip,[Date.now()]);
        send(res,401,JSON.stringify({error:'Λάθος στοιχεία πρόσβασης.'}));
      },400);
    });return;
  }
  if(p==='/api/logout'){return send(res,200,'{"ok":true}','application/json',{'Set-Cookie':'gnc=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0'});}
  if(PUBLIC_FILES.has(p))return serveFile(req,res,p,false);
  if(p==='/'||p==='/index.html'){return user?serveFile(req,res,'ops.html',false):serveFile(req,res,'login.html',false);}
  if(p==='/v1'&&user)return serveFile(req,res,'app.html',false);
  if(!user){if(p.startsWith('/api/'))return send(res,401,'{"error":"unauthorized"}');res.writeHead(302,{Location:'/'});return res.end();}
  if(p.startsWith('/api/osint/'))return void OSINT.handle(req,res,u,{feedStatus:()=>status.feeds});
  if(p==='/api/news'){
    const since=Number(u.searchParams.get('since'))||0;
    return send(res,200,JSON.stringify({now:Date.now(),lastRefresh:status.lastRefresh,refreshMs:REFRESH_MS,count:items.length,items}));
  }
  if(p==='/api/status'){
    const feeds=Object.values(status.feeds);
    return send(res,200,JSON.stringify({now:Date.now(),lastRefresh:status.lastRefresh,refreshCount:status.refreshCount,feedsOk:feeds.filter(f=>f.ok).length,feedsTotal:feeds.length,feeds:status.feeds,user}));
  }
  return serveFile(req,res,p,/\.(jpg|png)$/.test(p));
}).listen(PORT,()=>console.log('listening',PORT));
