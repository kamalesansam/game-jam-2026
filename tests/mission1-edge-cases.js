// Mission 1 edge cases, run inside the game page: eval(await (await fetch('/tests/mission1-edge-cases.js')).text())
// Drives the game's fixed-step clock directly, so results do not depend on the frame rate. Numbers match docs/specs/mission-1-kitchen.md.
(()=>{const SZ=window.__game.kitchen.data.size, HX=SZ[0]/2, HZ=SZ[2]/2; const g=window.__game, m=g.mission, s=g.kitchen.data.spots, st=m.st, pl=g.play, inp=pl.input, T=m.T; const R=[]; const ok=(n,name,pass,info='')=>R.push(`${n}|${name}|${pass?'PASS':'FAIL'}|${info}`);
// a premonition film would hold the level until it ends, so the checks open the level without it
if(g.cinema&&g.cinema.active) g.cinema.skip(); if(!pl.active) g.walk({film:false}); if(!pl.active) throw new Error('the kitchen level did not start');
const run=(sec)=>{for(let i=0;i<Math.round(sec*60);i++){ if(st.paused) m.pause(false); pl.update(1/60);} }; const face=(a,stand,k)=>a.teleport(stand[0],stand[2],Math.atan2(k.x-stand[0],k.z-stand[2]));
const toRead=()=>{m.start(); run(5.1); inp.keys.clear();}; const placeBoth=()=>{face(m.player,s.lever_stand,m.knots.lever.at); face(m.partner,s.breaker_stand,m.knots.breaker.at);};
const toLive=(t)=>{toRead(); placeBoth(); st.t=T.read-0.01; run(0.05); run(Math.max(0,t-st.t));}; const E=()=>{inp.pressed.add('KeyE'); pl.update(1/60);}; const key=(c)=>{inp.pressed.add(c); pl.update(1/60);};
toLive(2.0); E(); run(4); ok(1,'early press burns the knot',st.phase==='miss'&&/TOO SOON/i.test(st.result),st.result);
toLive(3.2); m.player.teleport(-3,2,0); E(); ok(2,'E away from the knots does nothing',st.cut.lever===null&&!Object.keys(st.burned).length&&!m.player.locked);
toLive(3.1); E(); const c1=st.cut.lever; inp.keys.add('KeyE'); run(0.1); E(); ok(3,'held E counts once',st.cut.lever===c1); ok(4,'second press ignored',st.cut.lever===c1&&!Object.keys(st.burned).length); inp.keys.clear();
toLive(2.6); st.cut.lever=2.60; st.cut.breaker=3.61; run(3); ok(5,'cuts 1.01 s apart miss',st.phase==='miss'&&/ONE STRAND/i.test(st.result),st.result);
toLive(2.6); st.cut.lever=2.92; st.cut.breaker=3.69; run(2.5); ok('5b','cuts 0.77 s apart save',st.phase==='saved'||st.phase==='done',st.phase);
toLive(3.5); m.partner.teleport(s.start_b[0],s.start_b[2],0); st.cut.breaker=3.5; while(st.t<T.lever-1.5/60) pl.update(1/60); const tt=st.t; E(); ok(6,'cut in the last frame of the window counts',st.cut.lever!==null&&st.cut.lever<=T.lever,'pressed at '+tt.toFixed(3)+', cut at '+(st.cut.lever&&st.cut.lever.toFixed(3)));
const tipNow=()=>{m.frame(0.016,0); return document.getElementById('m-tip').textContent;};
toRead(); const i1=tipNow(); m.send(m.partner,m.knots.breaker.stand,'breaker'); const i2=tipNow(); face(m.player,s.lever_stand,m.knots.lever.at); pl.update(1/60); const i3=tipNow();
ok(7,'one instruction at a time: send, then walk, then wait',/press Q/i.test(i1)&&/walk to the steam lever/.test(i2)&&/Stay here/.test(i3),[i1,i2,i3].map(x=>x.slice(0,28)).join(' > '));
toRead(); run(5); key('KeyR'); ok(10,'R in the read phase restarts its clock',st.phase==='read'&&st.t<0.1,`t=${st.t.toFixed(2)} tries=${st.tries}`);
toLive(1.0); key('KeyR'); ok(11,'R during the live chain is ignored',st.phase==='live'&&st.t>1);
toLive(3.1); E(); run(1.9); const ph=st.phase; key('KeyR'); ok(12,'R during the saved freeze is ignored',ph==='saved'&&st.phase==='saved',ph);
m.start(); inp.keys.add('KeyW'); run(5.1); const held=inp.keys.has('KeyW'); const p0=m.player.pos.clone(); run(0.5); ok(13,'keys held into a phase change are released',!held&&m.player.pos.distanceTo(p0)<0.05,`held=${held} moved=${m.player.pos.distanceTo(p0).toFixed(2)}`); inp.keys.clear();
toLive(5.0); run(0.5); const a=st.phase; key('KeyR'); run(0.7); const b=st.phase; st.t=T.read-0.01; run(0.05); run(5.5); ok(28,'a second miss restarts again (no limit on tries)',a==='miss'&&b==='read'&&st.phase==='miss',[a,b,st.phase].join());
toLive(5.0); run(0.5); key('KeyR'); run(0.7); placeBoth(); st.t=T.read-0.01; run(0.05); run(3.1-st.t); E(); run(2); ok(29,'a save on the second try counts',st.phase==='saved'||st.phase==='done',st.phase);
m.start(); run(0.5); key('Space'); ok(30,'Space skips the card',st.phase==='read');
toLive(3.1); m.partner.teleport(s.start_b[0],s.start_b[2],0); E(); run(2.5); ok(31,'partner never sent: one strand cut',st.phase==='miss'&&/ONE STRAND/i.test(st.result),st.result);
toRead(); face(m.player,s.lever_stand,m.knots.lever.at); m.partner.teleport(-HX+1,-HZ+1,0); st.t=T.read-0.01; run(0.05); run(1.1); m.send(m.partner,m.knots.breaker.stand,'breaker'); run(2.0); E(); run(2.5); ok(32,'partner sent with 2 s left does not arrive',st.phase==='miss',st.result);
toRead(); face(m.player,s.lever_stand,m.knots.lever.at); m.send(m.partner,[-HX+1.6,0,HZ-1.4]); run(8); const pd=Math.hypot(m.partner.pos.x-(-HX+1.6),m.partner.pos.z-(HZ-1.4)); st.t=T.read-0.01; run(0.05); run(3.1-st.t); E(); run(2.5); ok(33,'partner at a spot that is not a knot cannot cut',pd<0.3&&st.phase==='miss',`arrived within ${pd.toFixed(2)} m, ${st.result}`);
toRead(); m.partner.teleport(s.lever_stand[0],s.lever_stand[2],0); m.send(m.partner,m.knots.breaker.stand,'breaker'); run(7); const bd=Math.hypot(m.partner.pos.x-s.breaker_stand[0],m.partner.pos.z-s.breaker_stand[2]); ok(34,'partner walks round the island to the knot',bd<0.3,`ended ${bd.toFixed(2)} m from the spot`);
toLive(2.0); E(); run(1.5); ok(35,'player cuts early: partner does not cut',st.cut.breaker===null);
toRead(); const ie=g.kitchen.data.island.z+g.kitchen.data.island.d/2; m.player.teleport(g.kitchen.data.island.x,ie+1.2,Math.PI); pl.turn(Math.PI); pl.push(0,1,6); run(6); const zi=m.player.pos.z; ok(14,'walking at the island stops at it',zi>ie+0.2,`stopped at z=${zi.toFixed(2)}, island edge ${ie.toFixed(2)}`);
pl.turn(0); pl.push(0,1,8); run(8); const zw=m.player.pos.z; pl.turn(Math.PI/2); pl.push(0,1,30); run(30); ok(18,'30 s of running at the walls stays in the room and on the floor',Math.abs(m.player.pos.y)<0.05&&Math.abs(m.player.pos.x)<HX-0.2&&zw<HZ-0.2,`x=${m.player.pos.x.toFixed(2)} z=${zw.toFixed(2)} y=${m.player.pos.y.toFixed(3)}`);
toRead(); m.player.teleport(m.grace.pos.x+0.9,m.grace.pos.z,-Math.PI/2); pl.turn(-Math.PI/2); pl.push(0,1,2); run(2); const dg=Math.hypot(m.player.pos.x-m.grace.pos.x,m.player.pos.z-m.grace.pos.z); ok(15,'walking into Grace: stopped by her',dg>0.45,`ended ${dg.toFixed(2)} m from her`);
toRead(); m.player.teleport(m.partner.pos.x,m.partner.pos.z+1.2,Math.PI); pl.turn(Math.PI); pl.push(0,1,3); run(3); const dp=Math.hypot(m.player.pos.x-m.partner.pos.x,m.player.pos.z-m.partner.pos.z); ok(16,'two leads meet: no lock, no overlap',dp>0.45,`${dp.toFixed(2)} m apart`);
toRead(); m.player.teleport(s.mat[0],s.mat[2],0); st.t=T.read-0.01; run(0.05); run(5.5); ok(19,'standing under the rack: freeze still happens, nothing lands',st.phase==='miss'&&g.kitchen.props.pot_rack.getWorldPosition(new g.scene.position.constructor()).y>1.95,`rack at y=${g.kitchen.props.pot_rack.getWorldPosition(new g.scene.position.constructor()).y.toFixed(2)}`);
toRead(); m.player.teleport(m.grace.pos.x,m.grace.pos.z-1.2,0); run(20); st.t=T.read-0.01; run(0.05); run(5.3); const gd=Math.hypot(m.grace.pos.x-s.mat[0],m.grace.pos.z-s.mat[2]); ok(20,'Grace blocked in the read phase is still at the mat at 5.35',gd<0.3,`${gd.toFixed(2)} m from the mat`);
toRead(); key('KeyT'); const tj=st.t; let w=0; while(st.phase==='read'&&w<20*60){pl.update(1/60);w++;} run(5.3); const gT=Math.hypot(m.grace.pos.x-s.mat[0],m.grace.pos.z-s.mat[2]); ok(52,'T lets 11:14 come within 17 s, Grace on the mat when it does',w/60>=3&&w/60<=17.1&&gT<0.3,`live after ${(w/60).toFixed(1)} s (clock jumped to ${tj.toFixed(1)}), Grace ${gT.toFixed(2)} m from the mat`);
toLive(0.5); const t0=st.t; pl.update(0.25); ok(27,'a 250 ms frame moves the clock at most 50 ms',st.t-t0<=0.0501,`${((st.t-t0)*1000).toFixed(0)} ms`);
toLive(0); let n=0; while(st.phase==='live'&&n<1000){pl.update(1/60);n++;} ok(26,'chain length is fixed in steps, whatever the frame rate',n>=320&&n<=322,`${n} steps of 1/60 s`);
const sig=()=>{toLive(0); const a=[]; for(let i=0;i<321;i++){pl.update(1/60); if(i%40===0)a.push(g.kitchen.props.skillet.position.x.toFixed(4)+g.kitchen.parts.tray.position.y.toFixed(4));} return a.join()+st.phase;}; const s1=sig(), s2=sig(); ok('AC5','chain identical across runs',s1===s2);
toRead(); m.player.teleport(HX-0.7,-HZ+0.6,0); pl.turn(Math.PI*0.25,0.0); run(0.5); const cp=g.camera.position; ok(21,'backed into a corner: camera stays inside the room',Math.abs(cp.x)<HX&&Math.abs(cp.z)<HZ,`camera x=${cp.x.toFixed(2)} z=${cp.z.toFixed(2)}`);
pl.follow.look(0,-99999); const up=pl.follow.pitch; pl.follow.look(0,99999); ok(22,'look is clamped',up<=0.91&&pl.follow.pitch>=-1.11,`${up.toFixed(2)} to ${pl.follow.pitch.toFixed(2)} rad`);
toRead(); m.pause(true); const tp=st.t; for(let i=0;i<120;i++) pl.update(1/60); ok(25,'paused: the clock does not move',st.t===tp&&st.paused); m.pause(false);
toRead(); window.dispatchEvent(new Event('blur')); ok(24,'window loses focus: game pauses',st.paused===true); m.pause(false);

// the saves before the drop falls (kitchen-saves.js)
{ const K=m.kitchenSaves, sv=(id)=>K.saves.find(x=>x.id===id), go=(id)=>{const it=sv(id); const a=it.at(); m.player.teleport(a.x+0.6,a.z+0.6,Math.atan2(-0.6,-0.6)); };
  const toLiveKeep=(t)=>{placeBoth(); st.t=T.read-0.01; run(0.05); run(Math.max(0,t-st.t));};
  toRead(); go('strip'); run(0.1); const el=document.getElementById('m-prompt'); ok(40,'walking up to the power strip shows its prompt',!el.hidden&&/Power strip/.test(el.textContent)&&/Switch off/.test(el.textContent),el.textContent);
  E(); ok(41,'E switches the strip off: the chain is stopped',st.fix.off&&st.fix.how==='strip');
  toLiveKeep(0.1); run(3.5); ok(42,'strip off: the drop lands and nothing follows',st.phase==='saved'||st.phase==='done',st.phase);
  toRead(); go('jug'); run(0.1); E(); ok(43,'E picks up the jug',K.S.carrying); go('jug_set'); run(0.1); E(); ok(44,'E under the drip sets it down: the chain is stopped',K.S.jug&&st.fix.off&&st.fix.how==='jug');
  toLiveKeep(0.1); run(3.5); ok(45,'jug under the drip: saved',st.phase==='saved'||st.phase==='done',st.phase);
  toRead(); go('skillet'); run(0.1); E(); run(1); ok(46,'E pushes the skillet back',K.S.skillet&&!st.fix.off);
  toLiveKeep(T.breakerOpen+0.05); face(m.player,s.breaker_stand,m.knots.breaker.at); E(); run(3); ok(47,'skillet back + breaker cut alone saves Grace',st.phase==='saved'||st.phase==='done',`${st.phase} ${st.result||''}`);
  toRead(); K.sendGrace(); run(20); const gd=Math.hypot(m.grace.pos.x-s.mat[0],m.grace.pos.z-s.mat[2]); ok(48,'the right words send Grace off the mat to the front door',gd>2,`${gd.toFixed(2)} m`);
  toLiveKeep(0.1); run(6); ok(49,'Grace at the door: the rack falls on an empty mat, saved',st.graceSaved&&(st.phase==='saved'||st.phase==='done'),st.phase);
  toRead(); ok(50,'a new try puts everything back',!st.fix.off&&!K.S.skillet&&!K.S.grace&&!K.S.jug);
  go('strip'); run(0.1); E(); go('jug'); run(0.1); E(); toLiveKeep(0.1); ok(51,'strip off, then the jug still in hand at 11:14: the strip save holds',st.fix.off&&st.fix.how==='strip'&&!K.S.carrying,`${st.fix.how} ${K.S.carrying}`); }
m.start(); window.__edge = R; return R.length + ' cases, ' + R.filter(r => r.includes('|FAIL|')).length + ' failed';})()
