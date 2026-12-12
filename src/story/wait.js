// A wait that runs on the wall clock, not on animation frames, so it still ends in a background tab (where
// requestAnimationFrame stops). Time spent paused does not count.
//   waitUnpaused(ms, isPaused) -> { promise, cancel }: the promise resolves true when the time is up, false on cancel.
export function waitUnpaused(ms, isPaused = () => false) {
  let id = 0, done = null;
  const promise = new Promise((resolve) => {
    let left = ms, last = Date.now();
    done = (v) => { clearInterval(id); id = 0; resolve(v); };
    id = setInterval(() => {
      const now = Date.now();
      if (!isPaused()) left -= now - last;
      last = now;
      if (left <= 0) done(true);
    }, 200);
  });
  return { promise, cancel: () => { if (id) done(false); } };
}
