// The tower of the hunt (handoff file 10, "The tower: hints, floors, and the full chain when you fail"): which room is
// on which floor, who is there and what can be looked at. Positions are each room's own, in metres (Y up, north is -z),
// read from its public/rooms/<room>/room.json. Nothing here adds a model to a room: every thing listed is already there.
//
// A thing: { id, name, at, size, text, frag?, real?, use? }
//   name   how the notes page lists it
//   at     the point the player looks at; size: how much of the room round it fills the view when inspected (metres)
//   text   the one line shown while it is inspected: what you see, never what it means
//   frag   the vision it looks like (FRAGMENTS below): inspecting it flashes that vision back, once it has been seen
//   real   true for a first link of that floor's chain (for the notes and the tests; the player is never told)
//   use    what E does to it (the tower page knows the names)
//   gain   how far the eye opens up when looking closely at something in a dark corner (1 if left out)

// Grace's round: the clock runs from 11:11:30 PM to 11:14:00 PM, when the bead lets go of the cold pipe.
export const ROUND = {
  who: 'grace', floor: 15, length: 150,          // seconds from the hint to the bead
  hour: 23, minute: 14, second: 0,               // when it lets go
  rideBase: 8, rideSpan: 7,                      // a ride costs 8 to 15 s of the clock, by how far it goes
  rideShow: [2.4, 4.6],                          // and the car is moving for this long
};

// the visions, in the order they come (src/tower-main.js, visionShots): each shows a little more of Grace's chain than
// the one before. The notes page lists the ones seen so far.
export const FRAGMENTS = [
  { id: 'bead', label: 'A bead of water, swelling on a pipe.' },
  { id: 'hum', label: 'A low hum. Sparks at a grey box.' },
  { id: 'steam', label: 'A hiss. A white plume against copper.' },
  { id: 'copper', label: 'Copper, swinging. A creak.' },
  { id: 'strip', label: 'A drop lands on a live power strip.' },
  { id: 'room', label: 'A kitchen. A woman at the counter.' },
];

export const PANEL = [29, 24, 21, 15, 3];   // top to bottom, as the buttons sit on the plate
// The car park is the basement: its button reads B1, and the counter passes 1 and G on the way down to it.
// (Its id stays 3, the number it had before it moved under the ground.)
export const LEVEL = { 29: 29, 24: 24, 21: 21, 15: 15, 3: -1 };
export const label = (id) => (id === 3 ? 'B1' : String(id));
export const levelText = (n) => (n >= 1 ? String(n) : n === 0 ? 'G' : `B${-n}`);
// which floor a button of the car's plate (public/rooms/lift/room.json, "plate") stands for
export const BUTTON = { 29: 29, 24: 24, 21: 21, 15: 15, B1: 3 };

// A floor's lift: door is the point you look at to call it, out and partner are where the leads stand when they have
// stepped out. x is the middle of its doorway and face the front of its shut leaves (north is -z, so the doorway looks
// north from the south wall), w and h the opening. The cafe kitchen has no lift doors of its own (its look is locked):
// the leads go through its alley door, and face is just clear of that door's push bar.

export const FLOORS = {
  29: {
    id: 29, room: 'studio', plate: 'Studio',
    lift: { door: [3.4, 1.15, 3.95], out: [3.4, 0, 2.85], partner: [2.5, 0, 3.25], x: 3.4, face: 4.118, wall: 4.25, w: 1.088, h: 2.3 },
    person: { id: 'claire', at: [0.4, -0.15], face: [0.4, -0.75], clip: 'reach', pace: 0.4 },
    things: [
      { id: 'coaster', name: 'A coaster on the bar', at: [-2.4, 0.96, -0.43], size: 0.3, real: true, text: 'A cork coaster, half over the edge of the bar.' },
      { id: 'tap', name: 'The boiling tap', at: [-4.35, 1.12, -1.15], size: 0.45, real: true, frag: 'steam', text: 'A tall tap over the bar. Its lever is pushed open, and nothing comes out.' },
      { id: 'hoist', name: 'The hoist in the roof', at: [0.4, 5.5, -0.75], size: 1.1, real: true, text: 'A chain hoist on one hook in the roof, right over the low table. The hook has no latch.' },
      { id: 'bucket', name: 'An ice bucket', at: [-3.85, 1.05, -1.0], size: 0.4, frag: 'bead', text: 'An ice bucket. Water beads on its side and runs to the bar.' },
      { id: 'goblets', name: 'Wine glasses', at: [-5.34, 1.85, -1.2], size: 0.45, text: 'Wine glasses on a lit shelf. They ring, faintly, when the lift moves.' },
      { id: 'clock', name: 'The clock by the lift', at: [5.47, 2.05, 2.85], size: 0.7, text: 'Red digits: 11:11. They have not changed since you came in.' },
      { id: 'lamp', name: 'The arc lamp', at: [-0.2, 1.75, 0.2], size: 0.7, text: 'An arc lamp over the sofa. Its foot is solid marble.' },
    ],
  },
  24: { id: 24, plate: 'Skywalk', locked: true },
  21: {
    id: 21, room: 'gym', plate: 'Gym',
    lift: { door: [-3.2, 1.15, 4.0], out: [-3.2, 0, 2.95], partner: [-2.3, 0, 3.35], x: -3.2, face: 3.903, wall: 4.0, w: 1.088, h: 2.15 },
    person: { id: 'joel', at: [1.2, -0.1], face: [1.0, -0.7], clip: 'reach', pace: 0.4 },
    things: [
      { id: 'pin', name: 'The weight stack', at: [-4.1, 0.95, 0.6], size: 0.8, gain: 2.2, real: true, text: 'The weight stack is pinned at the top. The pin sits half out of its hole.' },
      { id: 'treadmill', name: 'The treadmill', at: [-2.6, 0.7, -2.75], size: 1.3, gain: 1.8, real: true, frag: 'hum', text: 'The treadmill is still running, with nobody on it. Its motor hums.' },
      { id: 'flask', name: 'A steel flask', at: [-2.3, 1.2, -3.37], size: 0.3, real: true, text: 'A steel flask on the treadmill console. No cap.' },
      { id: 'ring', name: 'The ring light', at: [3.7, 1.6, -2.75], size: 0.6, real: true, text: 'A ring light on a thin tripod, lit, its cable run across to the wall.' },
      { id: 'rail', name: 'The light rail', at: [1.0, 3.55, -0.6], size: 1.2, real: true, frag: 'copper', text: 'Three spot lamps on one rail, over the platform. Dust has fallen from its fixings.' },
      { id: 'box', name: 'The breaker box', at: [4.85, 1.45, 1.7], size: 0.5, gain: 2.2, frag: 'hum', text: 'A breaker box on the wall, its door shut. It is quiet.' },
      { id: 'ball', name: 'A medicine ball', at: [-3.25, 0.2, -0.25], size: 0.5, gain: 2.4, text: 'A medicine ball, left by the machine. It does not roll.' },
      { id: 'clock', name: 'The wall clock', at: [-4.95, 2.7, -1.8], size: 0.5, text: 'A plain wall clock, high on the west wall.' },
    ],
  },
  15: {
    id: 15, room: 'kitchen', plate: 'Cafe',
    lift: { door: [3.2, 1.15, 3.98], out: [2.7, 0, 2.9], partner: [3.7, 0, 2.5], x: 3.2, face: 3.84, wall: 4.0 },
    things: [
      { id: 'pipe', name: 'The cold pipe', at: [-0.85, 3.37, 0.47], size: 0.35, real: true, frag: 'bead', text: 'A cold pipe runs over the island. One bead of water hangs under it, growing.' },
      { id: 'strip', name: 'The power strip', at: [-0.85, 0.96, 0.45], size: 0.4, real: true, use: 'strip', frag: 'strip', text: 'A power strip on the marble, switched on, its sockets facing up.' },
      { id: 'lever', name: 'The steam lever', at: [1.43, 1.05, 0.75], size: 0.4, real: true, frag: 'steam', text: 'The steam lever on the copper coffee machine. It moves at a touch.' },
      { id: 'breaker', name: 'The breaker box', at: [1.95, 1.475, 3.8], size: 0.5, real: true, frag: 'hum', text: 'The breaker box by the door hums. Its handle sits halfway.' },
      { id: 'rack', name: 'The pot rack', at: [0.05, 3.05, 0.25], size: 0.9, real: true, frag: 'copper', text: 'The pot rack hangs from a single wooden peg in the beam. It creaks.' },
      { id: 'skillet', name: 'A skillet', at: [0.35, 0.96, 0.65], size: 0.45, text: 'A cast iron skillet left on the island, by the toaster\'s tray.' },
      { id: 'sink', name: 'The sink', at: [3.8, 0.95, -3.75], size: 0.6, gain: 1.7, frag: 'bead', text: 'A steel sink on the wall. Its tap drips, slow and steady.' },
      { id: 'kettle', name: 'A kettle', at: [-0.6, 1.02, -3.64], size: 0.35, text: 'An old kettle by the window. Cold.' },
      { id: 'pans', name: 'Copper pots on the shelf', at: [4.82, 1.7, 2.4], size: 0.6, gain: 1.6, frag: 'copper', text: 'Copper pots on a steel shelf. They sit square and still.' },
    ],
  },
  3: {
    id: 3, room: 'carpark', plate: 'Car park',
    lift: { door: [-1.0, 1.15, 6.5], out: [-1.6, 0, 5.3], partner: [-0.4, 0, 5.2], x: -1.0, face: 6.403, wall: 6.5, w: 1.088, h: 2.15 },
    person: { id: 'frank', at: [9.2, 0.8], face: [9.0, 4.2], clip: 'reach', pace: 0.35 },
    things: [
      { id: 'trolley', name: 'A shopping trolley', at: [-9.4, 0.75, 0.9], size: 0.9, real: true, text: 'A trolley at the foot of the ramp. One front wheel is turned sideways.' },
      { id: 'chock', name: 'The wheel chock', at: [-1.52, 0.12, -0.67], size: 0.45, real: true, text: 'A chock under the van\'s front wheel. It is not square to the tyre.' },
      { id: 'lock', name: 'The barrier', at: [7.4, 1.0, 3.2], size: 0.7, real: true, text: 'The barrier arm is down. Its manual lock is off.' },
      { id: 'sign', name: 'The PARK sign', at: [9.2, 2.15, 0.6], size: 1.1, real: true, frag: 'copper', text: 'A steel sign hangs from the sprinkler main, by one bracket.' },
      { id: 'main', name: 'The sprinkler main', at: [7.8, 2.72, 0.0], size: 0.5, frag: 'bead', text: 'The sprinkler main sweats in the cold. A drop gathers under a joint.' },
      { id: 'tube', name: 'A tube light', at: [-1.0, 2.74, 0.0], size: 0.9, frag: 'hum', text: 'A tube light over the aisle. It buzzes, and dips now and then.' },
      { id: 'drum', name: 'An oil drum', at: [-3.8, 0.6, 6.15], size: 0.6, text: 'An oil drum by the lift. A dark ring on the floor under it, long dry.' },
      { id: 'wet', name: 'A wet floor sign', at: [-6.0, 0.35, 1.6], size: 0.6, text: 'A wet floor sign. The floor is dry.' },
    ],
  },
};

// Every floor is also a level on a page of its own (src/main.js): which level a floor's button opens, and the levels
// that are live. A lift outside the tower hunt (the skywalk's lobby) only lights a button whose level is in BUILT.
// When a level's page goes live, its number is added here.
export const PAGES = { 15: 2, 21: 3, 3: 4, 29: 5 };
export const BUILT = [2, 3, 4, 5, 6];
// the address a floor's button opens, or null. co: { code, role, lead } on a two-laptop night
export function pageOf(floor, co = null) {
  const n = PAGES[floor];
  if (!n || !BUILT.includes(n)) return null;
  return `/?level=${n}&from=lift` + (co ? `&room=${co.code}&as=${co.role}&lead=${co.lead}` : '');
}

// 11:14:00 PM minus the seconds left, as the clock over the lift doors shows it
export function clockText(left) {
  const end = ROUND.hour * 3600 + ROUND.minute * 60 + ROUND.second;
  const t = Math.max(0, Math.round(end - Math.max(0, left)));
  const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = t % 60;
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
}
// what a ride from one floor to another costs on the clock, and how long the car is moving
export function rideOf(from, to) {
  const k = Math.min(1, Math.abs(LEVEL[to] - LEVEL[from]) / 26);
  return { cost: ROUND.rideBase + ROUND.rideSpan * k, show: ROUND.rideShow[0] + (ROUND.rideShow[1] - ROUND.rideShow[0]) * k };
}
