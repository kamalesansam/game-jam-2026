// Solo, one lead (owner, 13 Dec): the other lead is switched off. They are never drawn and never block you, and
// whatever they would have said is said by your own lead, to you. Both leads have every line in their own voice
// (public/voices/sam and /tanu hold the same lines), so the line keeps its voice.
// On when New game picked "Solo, one lead" ('bat.alone') or the page has ?alone; never in a co-op room.
const q = new URLSearchParams(location.search);
const coop = /^[A-Za-z]{4}$/.test(q.get('room') || '');
let on = false;
try { on = q.has('alone') || JSON.parse(localStorage.getItem('bat.alone') || 'false') === true; } catch { on = q.has('alone'); }
if (coop) on = false;
export const alone = () => on;
export function leadId() {
  let l = 'sam';
  try { l = JSON.parse(localStorage.getItem('bat.lead') || '"sam"'); } catch { /* default */ }
  const given = q.get('lead');
  if (given === 'sam' || given === 'tanu') l = given;
  return l === 'tanu' ? 'tanu' : 'sam';
}
const isLead = (id) => id === 'sam' || id === 'tanu';
// the lead switched off: the one you did not pick
export const isAbsent = (a) => on && !!a && isLead(a.id) && a.id !== leadId();

// your lead's actors, newest last (each floor page can make its own)
const leads = [];
export function noteActor(a) {
  if (!on || !a || !isLead(a.id)) return;
  if (a.id === leadId()) { if (!leads.includes(a)) leads.push(a); return; }
  switchOff(a);
}
function switchOff(a) {
  if (a.__off) return;
  a.__off = true;
  try { Object.defineProperty(a.root, 'visible', { get: () => false, set: () => {}, configurable: true }); } catch { /* drawn after all */ }
  a.ghost = true;
  // not just hidden: the model comes out of the world altogether, so nothing of them is drawn, animated or cast
  try { if (a.look && a.look.model) a.root.remove(a.look.model); } catch { /* left in */ }
  a.update = () => {};
  try { a.physics.versus.Remove(a.ch.body); } catch { /* still solid to others */ }
}
const top = (o) => { let r = o; while (r && r.parent) r = r.parent; return r; };
// who says a line the switched-off lead had: your lead in the same scene, or the last one made
export function speakerFor(a) {
  const near = leads.filter((l) => !a.root?.parent || top(l.root) === top(a.root));
  return near[near.length - 1] || leads[leads.length - 1] || null;
}
export const leadName = () => (leadId() === 'tanu' ? 'Tanu' : 'Sam');
