import fs from 'fs';import {execSync} from 'child_process';import * as esbuild from 'esbuild';
execSync('node gaz.mjs',{stdio:'inherit'});
fs.mkdirSync('public/img',{recursive:true});
await esbuild.build({entryPoints:['ops.js'],bundle:true,minify:true,format:'iife',outfile:'public/ops.js'});
fs.cpSync('node_modules/cesium/Build/Cesium','public/cesium',{recursive:true});
await esbuild.build({entryPoints:['main.js'],bundle:true,minify:true,format:'iife',outfile:'public/app.js'});
for(const f of ['login.html','login.css','login.js','app.html','app.css','ops.html','ops.css'])fs.copyFileSync(f,'public/'+f);
for(const f of ['earth-blue-marble.jpg','earth-night.jpg','earth-topology.png','night-sky.png'])fs.copyFileSync('node_modules/three-globe/example/img/'+f,'public/img/'+f);
console.log('build ok');
