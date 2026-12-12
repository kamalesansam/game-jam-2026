// Level 1 (the skywalk) edge cases, run inside skywalk.html: eval(await (await fetch('/tests/level1-skywalk-edge-cases.js')).text())
// Drives the fixed-step clock and the real-time layer (slow motion, cards) directly, so results do not depend on the frame rate.
(()=>{const g=window.__game, L=g.level, st=L.st, pl=g.play, inp=pl.input, T=L.T, d=g.room.data, P=L.player, Q=L.partner; const R=[]; const ok=(n,name,pass,info='')=>R.push(`${n}|${name}|${pass?'PASS':'FAIL'}|${info}`);
if(!pl.active) g.begin();
const tick=()=>{ if(st.paused) L.pause(false); pl.update((1/60)*L.timeScale); L.frame(1/60,0); };
const run=(sec)=>{for(let i=0;i<Math.round(sec*60);i++) tick();};
const until=(f,max=30)=>{let n=0; while(!f()&&n<max*60){tick();n++;} return n/60;};
const key=(c)=>{inp.pressed.add(c); tick();};
const live=(t=0)=>{L.skipTo('live',-0.6); wedgeOff(); inp.keys.clear(); if(t>-0.6) while(st.t<t-1e-6) tick();};
const lookAt=(x,y,z)=>{const c=g.camera.position; pl.turn(Math.atan2(x-P.pos.x,z-P.pos.z),-0.12); tick(); const dx=x-c.x,dy=y-c.y,dz=z-c.z; pl.follow.pitch=Math.atan2(dy,Math.hypot(dx,dz)); tick();};
const doorX=d.door.x, W=L.wedge, wHome=W.position.clone(), wTurn=W.rotation.clone();
function wedgeOff(){ st.wedge='floor'; st.wedged=false; st.wedgeBang=false; W.position.copy(wHome); W.rotation.copy(wTurn); }
// the wedge: E next to it picks it up, E in the doorway (open) jams it in the track
const atWedge=()=>P.teleport(W.position.x-0.5,W.position.z,Math.PI/2);
const inDoor=()=>P.teleport(doorX-0.3,0,Math.PI/2);
const wedgeIn=()=>{atWedge(); key('KeyE'); inDoor(); key('KeyE'); return st.wedged;};
const setWedged=()=>{st.wedge='set'; st.wedged=true;};
const walkThrough=()=>{P.teleport(P.pos.x,0,Math.PI/2); pl.turn(Math.PI/2,-0.06); pl.push(0,1,3); return until(()=>st.through[P.id]||st.doom,4);};
const tipNow=()=>{L.frame(0,0); return document.getElementById('m-tip').textContent;};

// the opening
L.start(); run(1.0); const p0=st.phase; L.skip(); ok(1,'Space skips the opening',p0==='premo'&&st.phase==='title',p0+' > '+st.phase);
run(0.2); key('Space'); ok(2,'Space on the title card opens the planning (weigh)',st.phase==='weigh',st.phase);
{ L.start(); let shows=0, names=[]; const s0=L.card.show; L.card.show=(o)=>{shows++; names.push(o.name||'-'); return s0.call(L.card,o);}; const sec=until(()=>st.phase==='title',90); L.card.show=s0;
  ok(3,'the opening cuts away for the four strangers, then the partner, then you',shows===6&&names.slice(0,4).every(n=>n==='-')&&names[5]===(P.id==='tanu'?'Tanu':'Sam'),`${shows} cards: ${names.join(', ')}, ${sec.toFixed(1)} s`);
  ok(4,'the opening lasts under 40 s',sec<40,`${sec.toFixed(1)} s`); }

// the door and the wedge
live(0.5); atWedge(); key('KeyE'); ok(5,'E next to the wedge picks it up',st.wedge==='held',st.wedge);
inDoor(); key('KeyE'); ok(6,'E in the open doorway jams it in the track',st.wedge==='set'&&st.wedged,`wedge=${st.wedge} wedged=${st.wedged}`);
run(Math.max(0,T.power+1.0-st.t)); ok(7,'when the power cuts the leaves stop on the wedge: the door stays open',st.doorK>=0.85-1e-6,`doorK=${st.doorK.toFixed(2)}`);
inp.keys.clear(); walkThrough(); until(()=>st.phase!=='live',3); ok(8,'then you walk through: the level is won',st.phase==='won'||st.phase==='done',st.phase);
live(0.5); ok(9,'without the wedge the door slides shut after the power cuts',(run(Math.max(0,T.power+1.0-st.t)),st.doorK<0.05),`doorK=${st.doorK.toFixed(2)}`);
live(0.5); atWedge(); key('KeyE'); P.teleport(doorX-3,0,Math.PI/2); key('KeyE'); ok(10,'E away from the doorway does not drop the wedge',st.wedge==='held'&&!st.wedged,st.wedge);
live(0.5); const dm=until(()=>st.doom,8); ok(11,'shut in without the wedge: a death comes before the rail ends',!!st.doom&&st.t<T.railEnd,st.doom?`${st.doom.a.id} by ${st.doom.how} at ${st.t.toFixed(2)}`:'none');
{ live(0.5); atWedge(); key('KeyE'); inDoor(); run(Math.max(0,T.power+0.8-st.t)); key('KeyE'); ok(12,'E in the doorway after it has shut does nothing',!st.wedged,`doorK=${st.doorK.toFixed(2)}`); }

// what kills you
const dies=(x,z,t,how)=>{live(Math.max(0,t-1.0)); P.teleport(x,z,Math.PI/2); const w=until(()=>st.doom,2.5); return st.doom&&st.doom.how===how&&st.doom.a===P;};
ok(18,'standing under the light strip',dies(-3.7,-0.95,T.strip,'strip'),st.doom?`${st.doom.how} at ${st.t.toFixed(2)}`:'lived');
ok(19,'standing in the cross brace\'s path',dies(-2.3,0.75,T.brace,'brace'),st.doom?`${st.doom.how} at ${st.t.toFixed(2)}`:'lived');
ok(20,'standing on the south side of the span when the handrail goes',dies(2.0,0.6,T.rail+0.3,'rail'),st.doom?`${st.doom.how} at ${st.t.toFixed(2)}`:'lived');
{ live(0.5); const s=T.strip; P.teleport(-3.7,0.9,Math.PI/2); until(()=>st.t>=T.stripLet+0.6||st.doom,4); ok(21,'the south side under the strip is safe from it',!st.doom||st.doom.how!=='strip',st.doom?st.doom.how:'no death'); }
{ live(5.1); P.teleport(doorX-0.9,-0.4,Math.PI/2); Q.teleport(doorX-0.9,0.45,Math.PI/2); const lived=!until(()=>st.doom,0.6); ok(22,'not through at 5.4 s, no wedge, the door shut: the end of the rail reaches you',!lived&&st.doom.how==='door',st.doom?st.doom.how:'lived'); }
{ live(0); const r0=st.doom; until(()=>st.doom,7); const at=st.t, sc=[]; for(let i=0;i<20;i++){tick(); sc.push(L.timeScale);} ok(23,'death: the world slows to 0.12 before the card',Math.min(...sc)<0.2&&Math.min(...sc)>=0.1-1e-9||L.card.active,`scale down to ${Math.min(...sc).toFixed(2)} from ${at.toFixed(2)}`);
  until(()=>L.card.active,2); ok(24,'then the red card, with your name',L.card.active&&/Sam|Tanu/.test(L.card.canvas.getAttribute('aria-label')),L.card.canvas.getAttribute('aria-label'));
  until(()=>!L.card.active,6); until(()=>!st.rewind,3); ok(25,'after the card the night winds back to 11:10:51 and goes again',st.phase==='live'&&st.t<0.2&&!st.dead[P.id],`t=${st.t.toFixed(2)}`); }
{ g.level.st.calm=true; live(4.9); P.teleport(1.0,0.6,0); const n=until(()=>L.card.active,1.5); ok(26,'reduced motion: no slow motion, the card at once',n<0.4,`${n.toFixed(2)} s`); g.level.st.calm=false; }

// the others
{ live(0); P.teleport(doorX-0.35,-0.3,Math.PI/2); Q.teleport(doorX-0.35,0.3,Math.PI/2); setWedged(); until(()=>st.phase!=='live',3); run(Math.max(0,T.rib+1.0-st.t));
  const dead=L.strangers.filter(s=>st.dead[s.a.id]).map(s=>s.a.id.replace('stranger_','')); ok(27,'every stranger dies at their own link',dead.length===4,dead.join(', '));
  const out=L.four.every(f=>f.a.pos.x<-7.2&&!st.dead[f.a.id]); ok(28,'Grace, Joel, Frank and Claire get off the glass on their own',out,L.four.map(f=>f.a.id+' '+f.a.pos.x.toFixed(1)).join(', '));
  run(Math.max(0,T.end-st.t)); ok(29,'the span goes: west end hangs down by the end',g.room.span.rotation.z>0.9,`${g.room.span.rotation.z.toFixed(2)} rad`); }
{ live(0); const sig=()=>{L.skipTo('live',-0.6); const a=[]; for(let i=0;i<620;i++){pl.update(1/60); if(i%60===0)a.push(g.room.span.rotation.z.toFixed(5)+g.room.parts.brace_s.parent.rotation.x.toFixed(4)+g.room.parts.rail_3.parent.rotation.y.toFixed(4));} return a.join();}; ok(30,'the chain is the same on every run',sig()===sig()); }
{ live(0); P.teleport(doorX-1.0,0,Math.PI/2); pl.turn(Math.PI/2,-0.06); pl.push(0,1,2); run(2); ok(31,'walking into the shut door stops at it',!st.through[P.id]&&P.pos.x<doorX-0.2,`x=${P.pos.x.toFixed(2)}`); }
{ live(T.brace+0.9); const b=g.play.physics.solids.slice(-3)[1]; const y=b.GetPosition().GetY(); ok(32,'the fallen brace blocks the walkway',y>0,`collider at y=${y.toFixed(2)}`); }
{ live(-0.6); atWedge(); tick(); const i1=tipNow(); key('KeyE'); P.teleport(doorX-2.5,0,Math.PI/2); tick(); const i2=tipNow(); inDoor(); tick(); const i3=tipNow(); key('KeyE'); const i4=tipNow(); ok(33,'one instruction at a time: pick up, carry, set, go',/Pick up the rubber wedge/.test(i1)&&/Carry the wedge/.test(i2)&&/jam the wedge/.test(i3)&&/wedge is in/.test(i4),[i1,i2,i3,i4].map(x=>x.slice(0,24)).join(' > ')); }
{ live(0.5); L.pause(true); const t0=st.t; for(let i=0;i<120;i++){pl.update(1/60);} ok(34,'paused: the clock does not move',st.t===t0&&st.paused); L.pause(false); }
{ live(0.5); const t0=st.t; pl.update(0.25); ok(35,'a 250 ms frame moves the clock at most 50 ms',st.t-t0<=0.0501,`${((st.t-t0)*1000).toFixed(0)} ms`); }
{ live(1.0); key('KeyR'); ok(36,'R without the wedge goes back to the planning',st.phase==='weigh',st.phase); live(1.0); setWedged(); key('KeyR'); ok(36.5,'R with the wedge in restarts the run itself',st.phase==='live'&&st.t<-0.5,st.phase); }
{ live(0.2); P.teleport(4.0,0,Math.PI/2); pl.turn(Math.PI/2,-0.06); const x0=P.pos.x, y0=window.scrollY; const ev=new KeyboardEvent('keydown',{code:'ArrowUp',key:'ArrowUp',cancelable:true}); window.dispatchEvent(ev); run(0.6); window.dispatchEvent(new KeyboardEvent('keyup',{code:'ArrowUp',key:'ArrowUp'})); const moved=P.pos.x-x0; run(0.3); const x1=P.pos.x; run(0.3);
  ok(37,'the up arrow walks forward like W, and stops on release',moved>0.3&&Math.abs(P.pos.x-x1)<0.05&&ev.defaultPrevented&&window.scrollY===y0,`moved ${moved.toFixed(2)} m, page kept still=${ev.defaultPrevented}`); }
{ localStorage.removeItem('bat.saved'); live(0); P.teleport(doorX-0.35,-0.3,Math.PI/2); Q.teleport(doorX-0.35,0.3,Math.PI/2); setWedged(); until(()=>st.phase==='done',14); let v=null; try{v=JSON.parse(localStorage.getItem('bat.saved'));}catch{} ok(38,'escaping marks level 1 done, so the menu opens the kitchen',Array.isArray(v)&&v.includes(1),JSON.stringify(v)); }
{ const keep=L.shots(); const orig=keep.slice();
  L.setShots((k)=>[{from:-6,to:k.T.crack,cam:()=>({pos:k.P(-2,1.6,0.8),look:k.P(-6,1.2,0),fov:50})},...orig.slice(1)]);
  L.start(); const t0=st.t; let deadEarly=false, cards=[], end=null; const s0=L.card.show; L.card.show=(o)=>{ if(st.cardFor&&o.len==='film'&&!o.line) cards.push(st.cardFor); return s0.call(L.card,o); };
  for(let i=0;i<60*60&&st.phase==='premo';i++){ tick(); if(st.t<0&&Object.keys(st.dead).length) deadEarly=true; }
  L.card.show=s0; end=st.phase; L.setShots(()=>orig);
  ok(39,'a recut opening can start at -6 s, nobody dies before 0, and both leads\' cards still play',Math.abs(t0+6)<0.05&&!deadEarly&&cards.includes('partner')&&cards.includes('player')&&end==='title',`start ${t0.toFixed(2)}, early deaths ${deadEarly}, cards ${cards}, ended in ${end}`); }
L.skipTo('live',-0.6); window.__edge=R; return R.length+' cases, '+R.filter(r=>r.includes('|FAIL|')).length+' failed';})()
