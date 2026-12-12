# The title intro's trailer reel (public/home/intro/reel.mp4)

The reel is cut from the game's own premonition films, rendered frame by frame in headless Chrome (software WebGL),
so it shows the real rooms and people. Run `npx vite --port 5200` in the repo, then:

1. `node rec.mjs http://localhost:5200/premo.html out/kitchen 4 40` (and `premo-room.html?room=gym|carpark|studio`):
   a 4 fps contact run of a whole film, to pick moments.
2. `node recsky.mjs out/sky 4 60`: the same for the skywalk's opening vision.
3. `node rec2.mjs URL out/k24 "4.0-12.9,21.3-22.0"`: 24 fps frames inside the given windows (seconds of the film).
4. `python3 build.py`: the cut list (CUTS) becomes 24 fps frames with a push-in, a harder grade and flash frames;
   then `ffmpeg -framerate 24 -i frames/%04d.jpg -c:v libx264 -crf 24 -pix_fmt yuv420p -movflags +faststart reel.mp4`.

The words over the reel (WORDS in src/ui/title-intro.js) are timed to the cut list's start times.
The paths in these scripts point at /tmp/rec and /tmp/reel; change them to taste. Needs puppeteer-core and Pillow.
