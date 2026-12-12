# By a Thread

A browser game made for Game Jam Hyderabad 2026 by **Sam Kamalesan** and **Tanushka V**.

**Final Destination meets a co-op rescue, all in one tower.** At 11:10 PM a boy kicks a pebble across a glass skywalk, and you watch everyone on it die. Then you wake up seconds before it starts. By a Thread is about catching a disaster while it is still small: every floor of the tower has one person about to be killed by a chain of ordinary things (a dripping pipe, a loose pin, a wheel chock), and you get a premonition, a ticking clock and one chance to find the first link and break it. Play solo with your partner at your side, or with a friend on a second laptop. The rooms are real Blender scenes baked for the browser, running live in three.js, and the music, rain, footsteps and crashes are real recordings, not synthesised sounds.

You see it before it happens: a vision of one small thing setting off a chain of accidents that kills everyone around you. Then you wake up seconds before it starts. You know how it goes. Can you break the chain in time and get everyone out alive?

## Play it

- **Live:** https://by-a-thread.pages.dev
- Mirror: https://by-a-thread.vercel.app

It runs in a desktop browser (Chrome, Edge, Firefox or Safari) on a laptop or desktop, with a keyboard and a mouse. Headphones help. The first level is a large download, so give it a minute on a slow connection.

## How to play

1. On the home screen, pick **New game**, then **Solo**, choose your lead (Sam or Tanu) and press **Begin**.
2. Watch the vision. It shows you every link in the chain: what breaks first, what that knocks loose, and who it reaches. Press Space to skip it on a replay.
3. You wake up just before the first link goes. Use what you saw: walk up to people and bring them to safety, switch off or move the thing that starts the chain, and send your partner where they are needed.
4. If someone dies, the game shows you how and winds back to the start of the moment. Try again with what you learned.

The first time you reach level 1, a short guide at the bottom left teaches the keys one at a time.

### Levels

1. **The skywalk.** A glass bridge 24 floors up. A boy's pebble cracks the floor. Get everyone off the glass before the span goes.
2. **The kitchen.** A restaurant kitchen on floor 15. A dripping pipe, a live power strip and a heavy pot rack. Save Grace.

More floors of the tower open as the levels are finished.

## Controls

| Key | What it does |
|---|---|
| W A S D or arrow keys | Walk |
| Mouse | Look around (click the screen first so the view follows the mouse) |
| E | Use what the prompt shows: bring someone with you, ask them to wait, hold the door release, pick up or switch off a thing |
| Q | Send your partner to the thing you are looking at (playing solo) |
| 1, 2, 3 | Pick an answer when someone talks to you |
| Space | Skip the opening vision |
| Enter | Start the moment now / go on to the next level |
| Esc or P | Pause |
| R | Start the level again (from the pause screen or the end) |
| M | Back to the menu (from the pause screen or the end) |
| F | Full screen on and off (home screen and kitchen; also in Settings) |

Mouse speed, volume, picture quality and less motion are in **Settings** on the home screen.

## Play together (two laptops)

Two players, each on their own laptop, share one night. Each of you plays one of the two leads.

1. Both of you open https://by-a-thread.pages.dev.
2. One of you goes to **Play together** (or **New game**, then **Together**), then **Host a room**. The game shows a four-letter room code.
3. Tell your partner the code. They go to **Play together**, then **Join a room**, type the code and press **Join**.
4. When the host's screen shows your partner has joined, the host presses **Start together**.
5. You both watch the vision, then play the same moment at the same time. The host keeps the lead they chose and the guest plays the other one.
6. At the end of a level the host presses Enter and takes you both to the next one.

Good to know:

- Pausing only pauses your own hands. The night keeps going for your partner.
- If your partner drops out, the game waits for them. After ten seconds you can press **C** to carry on alone.
- In the kitchen, either of you can do any save; split up and cover two things at once.

## Run it yourself

You need Node.js 22.

```sh
npm install
npm run dev        # http://localhost:5173
npm run build      # a production build in dist/
```

Useful addresses while developing:

- `/skywalk.html?play` starts level 1 straight away. Add `&live` to skip the opening, or `&controls` to see the controls guide again.
- `/?level=2` opens the kitchen.
- `?stats` shows the frame rate and draw calls.

## Built with

three.js for the rendering, Jolt Physics for the collapses and falling objects, Blender for the rooms and baked lighting, Supabase Realtime for the two-laptop rooms, and Vite.

## Team

- **Sam Kamalesan**
- **Tanushka V**

Every outside model, texture, sound, voice and the AI tools we used are listed in [CREDITS.md](CREDITS.md).
