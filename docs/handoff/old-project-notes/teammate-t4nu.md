# Teammate t4nu's work (old project note, 12 Dec)

- t4nu = Sam's teammate, GitHub login tx4nu. Works in the same repo kamalesansam/game-jam-2026, also via Claude sessions.
- 11:00 UTC check: t4nu's only commits were 178ae83 and 5d9ca13 on branches tx4nu-dev / tx4nu-avatars: leads become HAIRLINE Sam and HAIRLINE Sky (tools/avatar/hairline_leads.mjs, src/engine/natural.js arm swing).
- Characters: the avatar thread rebuilds t4nu's sam.glb/tanu.glb with our Mixamo walks, soles, creases into assets-src/walks/t4nu/ and shows Sam before replacing public/characters. Keep natural.js OFF for files with userData.gait (or keep only its wrist/finger part).
- 11:50 UTC t4nu pushed branch tx4nu-voice (31+ commits): talk.js speech bubbles + ElevenLabs mp3s (public/voices, tools/voices.mjs, voice-lines.json), captions.js, plus mini missions (flick sugar cubes, minigames, coins, weigh, push), levels 3-5 (gym3/carpark4/studio5), intro/chapter cards, failure.js, hints.js. Its "vision" = our premonition.
- 12:05 UTC Sam's decisions: leads = t4nu's FULL-DETAIL Sam (165k tris) and Sky (374k) on our walks: PR 12 merged. Sam declined t4nu's lighter ffdefc1 pair (PR 13 closed). Don't re-offer slimming.
- Pulling main into Sam's checkout: the device's sandboxed shell had no GitHub access; threads used a git bundle written to ~/Downloads, fetched it, rebase --autostash, then deleted it. Device git had no identity: pass -c user.name/-c user.email.
- When t4nu's voice work is merged: voice, captions, conversations go into skywalk L1, kitchen L2 and the premonition films; skip mini missions; rename vission -> premonition (or hint for in-level hints). Owner was the thread "Merge Tanu's voice, captions and characters".
