const gaz = require('./gaz.json');
const extra = [
 ['Gaza',31.5,34.47],['Gaza Strip',31.42,34.36],['West Bank',31.95,35.25],['Ramallah',31.9,35.2],['Jerusalem',31.77,35.21],['Tel Aviv',32.08,34.78],
 ['Kyiv',50.45,30.52],['Kiev',50.45,30.52],['Kharkiv',49.99,36.23],['Odesa',46.48,30.72],['Donetsk',48.0,37.8],['Zaporizhzhia',47.84,35.14],['Crimea',45.3,34.4],
 ['Kremlin',55.75,37.62],['White House',38.897,-77.037],['Pentagon',38.871,-77.056],['Capitol Hill',38.89,-77.01],['Washington',38.907,-77.037],['Washington DC',38.907,-77.037],
 ['Brussels',50.85,4.35],['Strasbourg',48.58,7.75],['Downing Street',51.503,-0.128],['Westminster',51.5,-0.125],['Wall Street',40.707,-74.011],['Silicon Valley',37.39,-122.08],
 ['Taiwan',23.7,121.0],['Taipei',25.03,121.57],['Hong Kong',22.32,114.17],['Red Sea',20.0,38.0],['Strait of Hormuz',26.57,56.25],['Black Sea',43.4,34.0],['South China Sea',12.0,114.0],
 ['Athens',37.98,23.73],['Thessaloniki',40.64,22.94],['Cyprus',35.13,33.43],['Nicosia',35.18,33.38],['Ankara',39.93,32.86],
 ['Αθήνα',37.98,23.73],['Αθήνας',37.98,23.73],['Θεσσαλονίκη',40.64,22.94],['Ελλάδα',39.07,21.82],['Ελλάδας',39.07,21.82],['Κύπρος',35.13,33.43],['Κύπρο',35.13,33.43],
 ['Τουρκία',38.96,35.24],['Τουρκίας',38.96,35.24],['Ουκρανία',48.38,31.17],['Ουκρανίας',48.38,31.17],['Ρωσία',61.52,105.32],['Ρωσίας',61.52,105.32],['Μόσχα',55.75,37.62],
 ['Κίνα',35.86,104.2],['Κίνας',35.86,104.2],['ΗΠΑ',38.9,-77.04],['Ουάσιγκτον',38.9,-77.04],['Βρυξέλλες',50.85,4.35],['Ισραήλ',31.05,34.85],['Γάζα',31.5,34.47],['Ιράν',32.43,53.69],['Ιράν',32.43,53.69],
 ['Ευρωπαϊκή Ένωση',50.85,4.35],['Γερμανία',51.17,10.45],['Γαλλία',46.23,2.21],['Ιταλία',41.87,12.57],['Ισπανία',40.46,-3.75],['Βρετανία',55.38,-3.44],['Λονδίνο',51.51,-0.13],['Παρίσι',48.86,2.35],['Βερολίνο',52.52,13.4],['Ρώμη',41.9,12.5],['Λιβύη',26.34,17.23],['Αίγυπτος',26.82,30.8],['Συρία',34.8,38.99],['Λίβανος',33.85,35.86],['Ιαπωνία',36.2,138.25],['Ινδία',20.59,78.96],['Σερβία',44.02,21.0],['Αλβανία',41.15,20.17],['Βουλγαρία',42.73,25.49],['Σκόπια',42.0,21.43],['Βόρεια Μακεδονία',41.6,21.75]
];
const entries = [];
const add=(name,lat,lon,kind,cc,w,disp)=>{ if(name.length<3) return; entries.push({name,lat,lon,kind,cc,w,disp:disp||name}); };
for(const c of gaz.cities) add(c.n,c.lat,c.lon,'city',c.cc,2+Math.log10(c.pop));
for(const c of gaz.countries) for(const n of c.names) add(n,c.lat,c.lon,'country',c.cc,1,c.n);
for(const e of extra) add(e[0],e[1],e[2],'place',null,4);
// longest names first, dedupe by name (first wins; extras override)
const map=new Map();
for(const e of [...entries.filter(e=>e.kind==='place'),...entries.filter(e=>e.kind==='city'),...entries.filter(e=>e.kind==='country')]) if(!map.has(e.name)) map.set(e.name,e);
const list=[...map.values()].sort((a,b)=>b.name.length-a.name.length);
const esc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const isGreek=s=>/[\u0370-\u03ff]/.test(s);
const latin=list.filter(e=>!isGreek(e.name)), greek=list.filter(e=>isGreek(e.name));
const reL=new RegExp('(?<![\\p{L}\\p{N}])('+latin.map(e=>esc(e.name)).join('|')+")(?![\\p{L}\\p{N}])",'gu');
const reG=new RegExp('(?<![\\p{L}\\p{N}])('+greek.map(e=>esc(e.name)).join('|')+")(?![\\p{L}\\p{N}])",'gu');
// Name that are also common words: require not at pure lowercase (regex is case sensitive so ok). Blocklist ambiguous.
const block=new Set(['Jersey','Georgia','Turkey','Chad','Guinea','Niger','Jordan','Mali','Cuba','Man','Reunion','Grenada','Mayotte','Lima','Nice','Orange','Reading','Mobile','Victoria','Santiago','Cork','Split','Nancy','Berlin']);
function locate(text){
  const hits=new Map();
  for(const re of [reL,reG]){
    re.lastIndex=0; let m;
    while((m=re.exec(text))){
      const e=map.get(m[1]); if(!e) continue;
      if(block.has(e.name) && !(e.name==='Turkey'&&/Turkey\b(?!\s+(trot|day))/.test(text)&&false)) { if(!['Turkey','Georgia','Jordan','Chad','Niger','Berlin','Santiago','Lima','Victoria'].includes(e.name)) continue; if(e.name==='Turkey'||e.name==='Georgia'||e.name==='Jordan') { /* keep only with context */ if(!/(Ankara|Istanbul|Erdogan|Turkish|Tbilisi|Amman|Jordanian|Georgian)/.test(text)) continue; } }
      const h=hits.get(e.name)||{e,count:0,first:m.index}; h.count++; hits.set(e.name,h);
    }
  }
  if(!hits.size) return null;
  const arr=[...hits.values()].sort((a,b)=> (b.count*1+(a.first<b.first?0:0)) - (a.count*1) || a.first-b.first);
  // prefer city/place mentioned in title early; else most frequent
  let best=arr.sort((a,b)=> (b.e.kind!=='country')-(a.e.kind!=='country') || b.count-a.count || a.first-b.first)[0];
  return {name:best.e.disp,lat:best.e.lat,lon:best.e.lon,cc:best.e.cc||null,kind:best.e.kind};
}
module.exports={locate};
