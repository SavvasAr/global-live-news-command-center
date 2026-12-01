import cities from 'all-the-cities';
import fs from 'fs';
const countries = JSON.parse(fs.readFileSync('node_modules/world-countries/countries.json','utf8'));
const out = {countries:[], cities:[]};
for (const c of countries){
  const names = new Set([c.name.common, ...(c.altSpellings||[]).filter(s=>s.length>3)]);
  for (const d of [c.demonyms?.eng?.m]) if(d && d.length>4 && !/^(Guinean|Congolese)$/.test(d)) names.add(d);
  out.countries.push({n:c.name.common, cc:c.cca2, lat:c.latlng[0], lon:c.latlng[1], names:[...names]});
}
const big = cities.filter(c=>c.population>=400000).sort((a,b)=>b.population-a.population);
const seen=new Set();
for(const c of big){ if(seen.has(c.name))continue; seen.add(c.name); out.cities.push({n:c.name,cc:c.country,lat:c.loc.coordinates[1],lon:c.loc.coordinates[0],pop:c.population}); }
fs.writeFileSync('gaz.json', JSON.stringify(out));
console.log(out.countries.length,out.cities.length, out.cities.slice(0,5));
