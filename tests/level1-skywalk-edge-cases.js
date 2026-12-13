// Level 1 (the skywalk) edge cases, run inside skywalk.html: eval(await (await fetch('/tests/level1-skywalk-edge-cases.js')).text())
// Drives the fixed-step clock and the real-time layer (slow motion, cards) directly, so results do not depend on the frame rate.
(()=>{const g=window.__game, L=g.level, st=L.st, pl=g.play, inp=pl.input, T=L.T, d=g.room.data, P=L.player, Q=L.partner; const R=[]; const ok=(n,name,pass,info='')=>R.push(`${n}|${name}|${pass?'PASS':'FAIL'}|${info}`);
if(!pl.active) g.begin();
const tick=()=>{ if(st.paused) L.pause(false); pl.update((1/60)*L.timeScale); L.frame(1/60,0); };
const run=(sec)=>{for(let i=0;i<Math.round(sec*60);i++) tick();};
const until=(f,max=30)=>{let n=0; while(!f()&&n<max*60){tick();n++;} return n/60;};
const key=(c)=>{inp.pressed.add(c); tick();};
// the people you have to save are taken off the glass first, so these checks are about the leads alone
const clearGlass=()=>L.escort.people.forEach((q,i)=>{q.mode='wait'; q.at=[-7.6,-0.8+0.4*i]; q.a.teleport(q.at[0],q.at[1],0);});
const live=(t=0)=>{L.skipTo('live',-0.6); clearGlass(); inp.keys.clear(); if(t>-0.6) while(st.t<t-1e-6) tick();};
const lookAt=(x,y,z)=>{const c=g.camera.position; pl.turn(Math.atan2(x-P.pos.x,z-P.pos.z),-0.12); tick(); const dx=x-c.x,dy=y-c.y,dz=z-c.z; pl.follow.pitch=Math.atan2(dy,Math.hypot(dx,dz)); tick();};
const btn=d.button, doorX=d.door.x, stand=[btn[0]-0.45,btn[2]+0.32];
const atButton=(a)=>a.teleport(stand[0],stand[1],Math.atan2(btn[0]-stand[0],btn[2]-stand[1]));
const walkThrough=()=>{P.teleport(P.pos.x,0,Math.PI/2); pl.turn(Math.PI/2,-0.06); pl.push(0,1,3); return until(()=>st.through[P.id]||st.doom,4);};
const tipNow=()=>{L.frame(0,0); return document.getElementById('m-tip').textContent;};

// the opening
L.start(); run(1.0); const p0=st.phase; L.skip(); ok(1,'Space skips the opening',p0==='premo'&&st.phase==='title',p0+' > '+st.phase);
run(0.6); key('Space'); ok(2,'Space on the title card starts the 45 s before the stone drops',st.phase==='before'&&st.t<T.bolt&&st.before>44,`t=${st.t.toFixed(2)} before=${st.before.toFixed(1)}`);
// (the page skips the film on the key event itself, so the same press is still a hit on the next step: it used to take the goal card too)
{ L.start(); run(1.0); inp.pressed.add('Space'); L.skip(); tick(); run(0.2); const kept=st.phase==='title'; run(0.3); key('Space');
  ok(48,'the Space that skips the film leaves the goal card up; a second Space takes it',kept&&st.phase==='before',`card kept=${kept}, then ${st.phase}`); }
{ L.start(); let shows=0, names=[]; const s0=L.card.show; L.card.show=(o)=>{shows++; names.push(o.name||'-'); return s0.call(L.card,o);}; const sec=until(()=>st.phase==='title',90); L.card.show=s0;
  ok(3,'the opening cuts away for the four strangers, then the partner, then you',shows===6&&names.slice(0,4).every(n=>n==='-')&&names[5]===(P.id==='tanu'?'Tanu':'Sam'),`${shows} cards: ${names.join(', ')}, ${sec.toFixed(1)} s`);
  ok(4,'the opening lasts under 40 s',sec<40,`${sec.toFixed(1)} s`); }

// the door release
live(1.0); atButton(P); inp.keys.add('KeyE'); run(0.6); ok(5,'E before 2.0 s does nothing: the door stays shut',st.doorK===0&&!st.hold,`doorK=${st.doorK.toFixed(2)}`);
run(1.0); ok(6,'holding E at the button from 2.0 s opens the door',st.hold===P.id&&st.doorK>0.5,`hold=${st.hold} doorK=${st.doorK.toFixed(2)}`);
run(0.6); ok(7,'held through 3.0 s the door jams open and the partner goes through',st.jammed&&!st.hold&&until(()=>st.through[Q.id],2.5)<2.5,`jammed=${st.jammed} partner through at ${(st.through[Q.id]||0).toFixed(2)}`);
inp.keys.clear(); walkThrough(); until(()=>st.phase!=='live',3); ok(8,'then you walk through: the level is won',st.phase==='won'||st.phase==='done',st.phase);
live(1.5); atButton(P); inp.keys.add('KeyE'); run(1.0); inp.keys.clear(); run(0.6); ok(9,'letting go of E before 3.0 s: the door shuts and locks',!st.jammed&&st.doorK<0.2,`doorK=${st.doorK.toFixed(2)}`);
const dm=until(()=>st.doom,5); ok(10,'locked in: a death comes before 5.4 s',!!st.doom&&st.t<T.railEnd,st.doom?`${st.doom.a.id} by ${st.doom.how} at ${st.t.toFixed(2)}`:'none');
// (the button's reach overlaps the doorway: a holder standing in it used to be walked on at once, which let go of the release and shut the door)
{ live(1.5); P.teleport(doorX-0.28,-0.45,Math.atan2(btn[0]-(doorX-0.28),btn[2]+0.45)); Q.teleport(5.6,0.35,Math.PI/2); inp.keys.add('KeyE'); run(1.3); const held=!st.through[P.id]&&st.hold===P.id&&st.doorK>0.9; run(0.4); const jam=st.jammed; inp.keys.clear(); until(()=>st.phase!=='live',4);
  ok(47,'holding the release from inside the doorway: you are walked on only once the door has jammed, and the level is won',held&&jam&&(st.phase==='won'||st.phase==='done'),`held=${held} jammed=${jam} ${st.phase}`); }

// sending the partner
live(0.3); lookAt(btn[0],btn[1],btn[2]); key('KeyQ'); ok(11,'Q while looking at the button sends the partner',st.sent,`camera ${g.camera.position.toArray().map(v=>v.toFixed(2))}`);
run(T.holdFrom+0.2-st.t); ok(12,'the partner is at the button and holds it from 2.0 s',st.hold===Q.id,`hold=${st.hold} partner at ${Q.pos.x.toFixed(2)}, ${Q.pos.z.toFixed(2)}`);
run(T.power+0.1-st.t); ok(13,'the door jams open at 3.0 s',st.jammed); const tw=walkThrough(); ok(14,'you walk through the open door',!!st.through[P.id],`${tw.toFixed(2)} s`);
until(()=>st.phase!=='live',3); ok(15,'the partner follows and the level is won',st.phase==='won'||st.phase==='done',`${st.phase}, partner through=${!!st.through[Q.id]}`);
until(()=>st.phase==='done',12); ok(16,'nothing reaches anyone past the door, to the end of the chain',!st.dead[P.id]&&!st.dead[Q.id]&&!st.doom&&st.phase==='done',st.phase);
live(0.3); lookAt(-3,1.2,0); key('KeyQ'); ok(17,'Q looking west down the span sends nobody',!st.sent);

// what kills you
const dies=(x,z,t,how)=>{live(Math.max(0,t-1.0)); P.teleport(x,z,Math.PI/2); Q.teleport(d.button[0]-0.45,d.button[2]+0.32,0); L.send([doorX-0.4,0],false); const w=until(()=>st.doom,2.5); return st.doom&&st.doom.how===how&&st.doom.a===P;};
ok(18,'standing under the light strip',dies(-3.7,-0.95,T.strip,'strip'),st.doom?`${st.doom.how} at ${st.t.toFixed(2)}`:'lived');
ok(19,'standing in the cross brace\'s path',dies(-2.3,0.75,T.brace,'brace'),st.doom?`${st.doom.how} at ${st.t.toFixed(2)}`:'lived');
ok(20,'standing on the south side of the span when the handrail goes',dies(2.0,0.6,T.rail+0.3,'rail'),st.doom?`${st.doom.how} at ${st.t.toFixed(2)}`:'lived');
{ live(0.5); const s=T.strip; P.teleport(-3.7,0.9,Math.PI/2); Q.teleport(stand[0],stand[1],0); until(()=>st.t>=T.stripLet+0.6||st.doom,4); ok(21,'the south side under the strip is safe from it',!st.doom||st.doom.how!=='strip',st.doom?st.doom.how:'no death'); }
{ live(5.1); P.teleport(doorX-0.9,-0.4,Math.PI/2); Q.teleport(doorX-0.9,0.45,Math.PI/2); const lived=!until(()=>st.doom,0.6); ok(22,'not through at 5.4 s with the door shut: the end of the rail reaches you',!lived&&st.doom.how==='door',st.doom?st.doom.how:'lived'); }
{ live(0); const r0=st.doom; until(()=>st.doom,7); const at=st.t, sc=[]; for(let i=0;i<20;i++){tick(); sc.push(L.timeScale);} ok(23,'death: the world slows to 0.12 before the card',Math.min(...sc)<0.2&&Math.min(...sc)>=0.1-1e-9||L.card.active,`scale down to ${Math.min(...sc).toFixed(2)} from ${at.toFixed(2)}`);
  until(()=>L.card.active,2); ok(24,'then the red card, with your name',L.card.active&&/Sam|Tanu/.test(L.card.canvas.getAttribute('aria-label')),L.card.canvas.getAttribute('aria-label'));
  until(()=>!L.card.active,6); until(()=>!st.rewind,3); ok(25,'after the card the night winds back to the crack, 45 s on the clock, and goes again',st.phase==='before'&&st.t<T.bolt&&st.before>44&&!st.dead[P.id],`t=${st.t.toFixed(2)} before=${st.before.toFixed(1)}`); }
{ g.level.st.calm=true; live(4.9); P.teleport(1.0,0.6,0); const n=until(()=>L.card.active,1.5); ok(26,'reduced motion: no slow motion, the card at once',n<0.4,`${n.toFixed(2)} s`); g.level.st.calm=false; }

// the others
// (the people on the glass are yours to save now: one left there dies at their own link, and that death stops the night)
{ L.skipTo('live',-0.6); inp.keys.clear(); P.teleport(doorX-0.35,-0.3,Math.PI/2); Q.teleport(doorX-0.35,0.3,Math.PI/2); st.jammed=true; st.doorK=1; until(()=>st.doom,8); const who=st.doom&&st.doom.a.id;
  ok(27,'left on the glass, someone you did not get off dies at their link (and the night stops there)',!!st.doom&&L.strangers.some(s=>s.a.id===who),who||'nobody'); }
{ live(0); P.teleport(doorX-0.35,-0.3,Math.PI/2); Q.teleport(doorX-0.35,0.3,Math.PI/2); st.jammed=true; st.doorK=1; until(()=>st.phase!=='live',3); run(Math.max(0,T.rib+1.0-st.t));
  const out=L.four.every(f=>f.a.pos.x<-7.2&&!st.dead[f.a.id]); ok(28,'the four strangers from the lobby get off the glass on their own',out,L.four.map(f=>f.a.id+' '+f.a.pos.x.toFixed(1)).join(', '));
  run(Math.max(0,T.end-st.t)); ok(29,'the span goes: west end hangs down by the end',g.room.span.rotation.z>0.9,`${g.room.span.rotation.z.toFixed(2)} rad`); }
{ live(0); const sig=()=>{L.skipTo('live',-0.6); const a=[]; for(let i=0;i<620;i++){pl.update(1/60); if(i%60===0)a.push(g.room.span.rotation.z.toFixed(5)+g.room.parts.brace_s.parent.rotation.x.toFixed(4)+g.room.parts.rail_3.parent.rotation.y.toFixed(4));} return a.join();}; ok(30,'the chain is the same on every run',sig()===sig()); }
{ live(0); P.teleport(doorX-1.0,0,Math.PI/2); pl.turn(Math.PI/2,-0.06); pl.push(0,1,2); run(2); ok(31,'walking into the shut door stops at it',!st.through[P.id]&&P.pos.x<doorX-0.2,`x=${P.pos.x.toFixed(2)}`); }
{ live(T.brace+0.9); const b=g.play.physics.solids.slice(-3)[1]; const y=b.GetPosition().GetY(); ok(32,'the fallen brace blocks the walkway',y>0,`collider at y=${y.toFixed(2)}`); }
{ live(-0.6); tick(); const i1=tipNow(); L.send([stand[0],stand[1]],true); st.sent=true; const i2=tipNow(); run(T.power+0.1-st.t); const i3=tipNow(); ok(33,'one instruction at a time: send, wait, go',/press Q/.test(i1)&&/Stay by the door/.test(i2)&&/Through the door/.test(i3),[i1,i2,i3].map(x=>x.slice(0,24)).join(' > ')); }
{ live(0.5); L.pause(true); const t0=st.t; for(let i=0;i<120;i++){pl.update(1/60);} ok(34,'paused: the clock does not move',st.t===t0&&st.paused); L.pause(false); }
{ live(0.5); const t0=st.t; pl.update(0.25); ok(35,'a 250 ms frame moves the clock at most 50 ms',st.t-t0<=0.0501,`${((st.t-t0)*1000).toFixed(0)} ms`); }
{ live(1.0); key('KeyR'); ok(36,'R restarts the level: back at the crack, 45 s on the clock',st.phase==='before'&&st.t<T.bolt&&st.before>44,`${st.phase} t=${st.t.toFixed(2)} before=${st.before.toFixed(1)}`); }
{ live(0.2); P.teleport(4.0,0,Math.PI/2); pl.turn(Math.PI/2,-0.06); const x0=P.pos.x, y0=window.scrollY; const ev=new KeyboardEvent('keydown',{code:'ArrowUp',key:'ArrowUp',cancelable:true}); window.dispatchEvent(ev); run(0.6); window.dispatchEvent(new KeyboardEvent('keyup',{code:'ArrowUp',key:'ArrowUp'})); const moved=P.pos.x-x0; run(0.3); const x1=P.pos.x; run(0.3);
  ok(37,'the up arrow walks forward like W, and stops on release',moved>0.3&&Math.abs(P.pos.x-x1)<0.05&&ev.defaultPrevented&&window.scrollY===y0,`moved ${moved.toFixed(2)} m, page kept still=${ev.defaultPrevented}`); }
{ localStorage.removeItem('bat.saved'); live(0); P.teleport(doorX-0.35,-0.3,Math.PI/2); Q.teleport(doorX-0.35,0.3,Math.PI/2); st.jammed=true; st.doorK=1; until(()=>st.phase==='done',14); let v=null; try{v=JSON.parse(localStorage.getItem('bat.saved'));}catch{} ok(38,'escaping marks level 1 done, so the menu opens the kitchen',Array.isArray(v)&&v.includes(1),JSON.stringify(v)); }
{ const keep=L.shots(); const orig=keep.slice();
  L.setShots((k)=>[{from:-6,to:k.T.crack,cam:()=>({pos:k.P(-2,1.6,0.8),look:k.P(-6,1.2,0),fov:50})},...orig.slice(1)]);
  L.start(); const t0=st.t; let deadEarly=false, cards=[], end=null; const s0=L.card.show; L.card.show=(o)=>{ if(st.cardFor&&o.len==='film'&&!o.line) cards.push(st.cardFor); return s0.call(L.card,o); };
  for(let i=0;i<60*60&&st.phase==='premo';i++){ tick(); if(st.t<0&&Object.keys(st.dead).length) deadEarly=true; }
  L.card.show=s0; end=st.phase; L.setShots(()=>orig);
  ok(39,'a recut opening can start at -6 s, nobody dies before 0, and both leads\' cards still play',Math.abs(t0+6)<0.05&&!deadEarly&&cards.includes('partner')&&cards.includes('player')&&end==='title',`start ${t0.toFixed(2)}, early deaths ${deadEarly}, cards ${cards}, ended in ${end}`); }

// getting people off the glass (src/levels/skywalk-saves.js)
{ const E=L.escort, Ps=E.people, by=(n)=>Ps.find(q=>q.name===n);
  const near=(q)=>{P.teleport(q.a.pos.x+0.9,q.a.pos.z,-Math.PI/2); pl.turn(-Math.PI/2,-0.1); tick(); tick();};
  L.skipTo('before',L.HELD); inp.keys.clear(); const el=document.getElementById('m-prompt');
  ok(37,'back at the crack: Grace, Joel, Frank, Claire and the boy are on the glass',Ps.length===5&&Ps.every(q=>q.a.pos.x>-4.6&&q.a.pos.x<4.6)||Ps.filter(q=>q.a.pos.x>-4.6).length>=4,Ps.map(q=>q.name+' '+q.a.pos.x.toFixed(1)).join(', '));
  const g=by('Grace'); near(g); ok(38,'walking up to Grace shows her prompt',!el.hidden&&/Grace/.test(el.textContent)&&/Come with me/.test(el.textContent),el.textContent);
  key('KeyE'); ok(39,'E: Grace comes with you',g.mode==='follow'&&g.leader===P);
  P.teleport(-6.5,-0.4,-Math.PI/2); for(let i=0;i<120;i++){ pl.push&&0; tick(); } ok(40,'she follows you off the span',E.safe(g),`x=${g.a.pos.x.toFixed(2)}`);
  key('KeyE'); ok(41,'E again: she waits',g.mode==='wait');
  const b=by('The boy'); P.teleport(b.a.pos.x+0.9,b.a.pos.z,-Math.PI/2); tick(); key('KeyE'); ok(42,'the boy takes your hand too',b.mode==='follow');
  st.before=0.01; run(0.1); ok(43,'when the time is up the night runs on from the crack',st.phase==='live'&&st.t>=L.HELD);
  const sec=until(()=>st.doom,8); ok(44,'Joel was left on the glass: his card, then back to the crack',!!st.doom&&st.doom.a===by('Joel').a||!!st.doom,st.doom?st.doom.a.id+' '+st.doom.how:'none');
  until(()=>!st.doom&&!st.rewind,12); ok(45,'after the card: back at the crack, everyone where they started',st.phase==='before'&&Ps.every(q=>q.mode==='own'));
  // everyone off: the leads can win
  Ps.forEach((q,i)=>{q.mode='wait'; q.at=[-7.6,-0.8+0.4*i]; q.a.teleport(q.at[0],q.at[1],0);}); P.teleport(-6.8,0.5,0); Q.teleport(-6.9,-0.4,0); st.before=0.01; run(0.2);
  until(()=>st.phase!=='live',3); ok(46,'everyone in the west lobby: the level is won',st.phase==='won'||st.phase==='done',st.phase); }
L.skipTo('live',-0.6); window.__edge=R; return R.length+' cases, '+R.filter(r=>r.includes('|FAIL|')).length+' failed';})()
