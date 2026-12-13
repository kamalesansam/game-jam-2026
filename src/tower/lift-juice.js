import { juice } from '../engine/juice.js';
import { sound } from '../engine/sound.js';

// The game feel of the hunt's lift (src/lift-main.js) that the shared module (src/engine/juice.js) cannot see by
// itself: the eye finding a floor button, a finger on it, the doors meeting, the car pulling away and the brake taking
// it, the right floor and a wrong one, the heart as the minute comes near, and the night going back when it comes. It
// only watches the car (src/tower/lift.js) and the page's mode; neither knows it is there.
//   const feel = liftJuice({ car, clock, mode: () => mode, paused: () => paused }); each frame: feel();
export function liftJuice({ car, clock, mode, paused = () => false }) {
  let hot = car.hot, pressed = car.pressed, doors = car.doors, moving = car.moving, was = mode();
  return () => {
    const m = mode();
    if (paused()) return;
    // the eye comes to rest on a button: a faint tick (looking along the plate ticks from one to the next)
    if (car.hot !== hot) { hot = car.hot; if (hot && m === 'walk') juice.level(1, { k: 0.3 }); }
    // a finger on a button: the lens leans in, and a ring of light where it was pressed (its click is the car's own)
    if (car.pressed !== pressed) { pressed = car.pressed; if (pressed) juice.level(2, { k: 0.5, at: pressed.at, sound: false }); }
    // the leaves meet: the car takes the knock
    if (doors > 0 && car.doors === 0) { juice.kick(0, 0, 0.004, 0.2); juice.shake(0.05); }
    doors = car.doors;
    // the motor pulls the car away; while it runs the car hums under your feet; the brake takes it at the floor
    if (car.moving && !moving) juice.kick(0, -0.003, 0, -0.35);
    if (car.moving) juice.rumble(0.16, 0.15);
    if (!car.moving && moving) { juice.kick(0, -0.006, 0.003, 0.3); juice.shake(0.07); }
    moving = car.moving;
    // what the doors open on, and the minute coming
    if (m !== was) {
      if (m === 'go') juice.level(3, { k: 1, glow: 'warm' });                          // the right floor: you found them
      else if (m === 'look') juice.level(2, { k: 0.4, glow: 'cold', sound: false });   // a quiet floor, its person busy and fine
      else if (m === 'say' && clock.left <= 0) { juice.reset(); sound.play('rewind'); }   // too late: the night goes back a minute
      was = m;
    }
    // the last twenty seconds before the minute: the heart is heard and quickens (a ride eats the clock faster still)
    if (clock.on && clock.left < 20 && (m === 'walk' || m === 'ride' || m === 'look')) juice.danger(0.7 * (1 - Math.max(0, clock.left) / 20));
  };
}
