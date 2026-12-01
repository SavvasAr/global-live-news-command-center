(()=>{
const c=document.getElementById('bg'),x=c.getContext('2d');let W,H,stars=[];
function rs(){W=c.width=innerWidth*devicePixelRatio;H=c.height=innerHeight*devicePixelRatio;stars=Array.from({length:220},()=>({x:Math.random()*W,y:Math.random()*H,r:Math.random()*1.4+.2,s:Math.random()*.25+.03}));}
rs();addEventListener('resize',rs);let t=0;
function draw(){t+=.004;x.clearRect(0,0,W,H);
 for(const s of stars){s.y+=s.s;if(s.y>H)s.y=0;x.fillStyle='rgba(180,230,255,'+(.3+.5*Math.abs(Math.sin(t*3+s.x)))+')';x.fillRect(s.x,s.y,s.r*devicePixelRatio,s.r*devicePixelRatio);}
 // wireframe globe
 const R=Math.min(W,H)*.42,cx=W*.5,cy=H*.52;x.lineWidth=1*devicePixelRatio;
 x.strokeStyle='rgba(143,180,200,.13)';
 for(let i=0;i<12;i++){const a=t+i*Math.PI/12;x.beginPath();x.ellipse(cx,cy,Math.abs(Math.cos(a))*R,R,0,0,Math.PI*2);x.stroke();}
 for(let k=-4;k<=4;k++){const y=k/5;const rr=Math.sqrt(1-y*y)*R;x.beginPath();x.ellipse(cx,cy+y*R,rr,rr*.16,0,0,Math.PI*2);x.stroke();}
 x.strokeStyle='rgba(143,180,200,.3)';x.beginPath();x.arc(cx,cy,R,0,Math.PI*2);x.stroke();
 for(let i=0;i<9;i++){const a=t*1.3+i*2.1,b=i*1.7;const px=cx+Math.cos(a)*Math.cos(b)*R*.95,py=cy+Math.sin(b)*R*.8;if(Math.sin(a)>-.2){const p=(t*3+i)%1;x.strokeStyle='rgba(214,69,69,'+(1-p)*.8+')';x.beginPath();x.arc(px,py,p*22*devicePixelRatio,0,Math.PI*2);x.stroke();x.fillStyle='#d64545';x.beginPath();x.arc(px,py,2.5*devicePixelRatio,0,Math.PI*2);x.fill();}}
 requestAnimationFrame(draw);}
draw();
const logEl=document.getElementById('log');const lg=t=>{logEl.textContent+='\n'+t;logEl.scrollTop=1e5;};const f=document.getElementById('f'),err=document.getElementById('err'),b=document.getElementById('b'),card=document.getElementById('card');
f.addEventListener('submit',async e=>{e.preventDefault();err.textContent='';b.disabled=true;b.firstChild.textContent='VERIFYING…';lg('> TLS CHANNEL ESTABLISHED');lg('> PRESENTING OPERATOR CREDENTIALS');
 try{const r=await fetch('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:document.getElementById('u').value.trim(),password:document.getElementById('p').value})});
  const j=await r.json().catch(()=>({}));
  if(r.ok){b.firstChild.textContent='ACCESS GRANTED';lg('> IDENTITY VERIFIED');lg('> LOADING OPERATIONS CENTER');location.replace('/');return;}
  err.textContent=j.error||'Authentication failed.';lg('> ACCESS DENIED');card.classList.remove('shake');void card.offsetWidth;card.classList.add('shake');
 }catch(_){err.textContent='Network error. Try again.';}
 b.disabled=false;b.firstChild.textContent='AUTHENTICATE';});
})();
