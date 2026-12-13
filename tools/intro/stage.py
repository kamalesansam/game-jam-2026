"""
stage.py: sets the opening's five worlds and writes them out as src/intro/worlds.js.

The opening is one steady flight through five dense collages of cut-out pictures, each seen first through a way
through in the middle of the one before (as in the intro it is modelled on):

  1 the skywalk    through the hole in the pane      Sam keeping people back, Tanu reading the floor by torch
  2 the kitchen    through the lift                  pots off the rack, the strip sparking; Sam taking the water away, Tanu with the plug pulled
  3 the gym        through a barbell collar's ring   Tanu lighting the loose rail with her torch, Sam holding a bar up overhead
  4 the penthouse  through the terrace door          the clock at 11:11; Sam carrying the ice bucket, Tanu reading her phone
  5 the two leads, standing, as tall as the screen   where it comes to rest, before the rewind to the name

A world is laid out mirrored about its middle: the way through in the centre, things in pairs either side, big
pieces cut off by the corners of the screen nearest us. Two ways to place a thing:

  see(name, x, y, w or h, depth)   by where it is SEEN when the eye stands before the world: x, y its middle, in
                                   units of which 100 make the height of the screen (x -89..89, y -50..50, down +)
  put(name, X, W or H, on or mid)  in metres in a room (U units to the metre, eye at cam): used where a room's
                                   floor, counter and ceiling matter (the first two worlds)

depth is how far behind (+) or in front of (-) the world's own plane a thing is; near things rush past first.
The picture with the way through is given in the engine's own units (raw), because its doorway is measured from it.

Run: python3 tools/intro/stage.py          (after tools/intro/build.py has made public/intro)
     python3 tools/intro/stage.py --check  also prints where each thing lands on a 16:9 screen
"""
import json, os, sys
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
PICS = os.path.join(HERE, '..', '..', 'public', 'intro')
OUT = os.path.join(HERE, '..', '..', 'src', 'intro', 'worlds.js')
CHECK = '--check' in sys.argv


def aspect(name):
    with Image.open(os.path.join(PICS, name + '.webp')) as im:
        return im.height / im.width


class Scene:
    def __init__(self, backdrop, U, cam, note):
        self.backdrop, self.U, self.cam, self.note = backdrop, U, cam, note
        self.layers, self.door = [], None

    def raw(self, name, x, y, w, depth=0.0, turn=0, flip=False, why=''):
        """A layer in the engine's own units."""
        depth += len(self.layers) * 1e-4          # no two at one depth: the engine sorts by it
        self.layers.append(dict(name=name, x=x, y=y, w=w, depth=depth, turn=turn, flip=flip, why=why))

    def put(self, name, X=0.0, W=None, H=None, on=None, mid=None, depth=0.0, turn=0, flip=False, why=''):
        """A thing in the room, in metres."""
        a = aspect(name)
        if W is None:
            W = H / a
        h = W * a
        if mid is None:
            mid = (on or 0.0) + h / 2
        self.raw(name, X * self.U, (self.cam - mid) * self.U, W * self.U, depth, turn, flip, why)

    def see(self, name, x, y, w=None, h=None, depth=0.0, turn=0, flip=False, why=''):
        """A thing placed by where it is seen when the eye stands before this world: x, y its middle and w its width
        (or h its height), in units of which 100 make the height of the screen (x -89..89, y -50..50, down is +).
        A layer nearer or farther than the world's own plane is seen larger or smaller, so it is given that much
        smaller or larger here."""
        if w is None:
            w = h / aspect(name)
        k = 1 + depth
        self.raw(name, x * k, y * k, w * k, depth, turn, flip, why)

    def js(self):
        rows = []
        for l in sorted(self.layers, key=lambda l: -l['depth']):
            s = f"{{ image: pic('{l['name']}'), x: {l['x']:.1f}, y: {l['y']:.1f}, w: {l['w']:.1f}, depth: {l['depth']:.4f}"
            if l['turn']:
                s += f", turn: {l['turn']}"
            if l['flip']:
                s += ', flip: true'
            s += ' },'
            rows.append(f"      {s}{'  // ' + l['why'] if l['why'] else ''}")
        door = f"\n    door: {json.dumps(self.door)}," if self.door else ''
        return f"  {{\n    // {self.note}\n    image: pic('{self.backdrop}'),\n    layers: [\n" + '\n'.join(rows) + f"\n    ],{door}\n  }},"

    def report(self):
        print(f'\n{self.backdrop}: {len(self.layers)} placements')
        for l in sorted(self.layers, key=lambda l: -l['depth']):
            k = 1 / (1 + l['depth'])
            w = l['w'] * k
            h = w * aspect(l['name'])
            x, y = l['x'] * k, l['y'] * k
            off = ' OFF' if (abs(x) - w / 2 > 89 or abs(y) - h / 2 > 50) else ''
            print(f"  {l['name']:<16} depth {l['depth']:+.2f}  at ({x:6.1f},{y:6.1f})  {w:5.1f} x {h:5.1f}{off}")


# ------------------------------------------------------------------------------------------------
# 1. The skywalk. The pebble has gone through the pane: its hole is the way through. Sam keeps people back with an arm
#    out behind him, Tanu is down on one knee reading the floor by her phone's torch. The lamps hang torn over them.
# ------------------------------------------------------------------------------------------------
sky = Scene('skywalk', U=40, cam=0.88, note='1. The skywalk: through the hole in the pane')
sky.raw('glass', -2.5, 1.9, 36, 0, why='the pane, standing on the floor. Its hole is the way through')
sky.put('arch', X=0, W=2.5, on=0, depth=0.45, why='the tower door behind the pane')
sky.put('handrail', X=-2.4, W=1.3, on=0, depth=0.3)
sky.put('handrail', X=2.4, W=1.3, on=0, depth=0.32, flip=True)
sky.see('umbrella', -76, 37, 40, depth=-0.3, turn=158, why='dropped, upturned, big in the near corner')
sky.put('linear-lamp', X=-1.9, W=1.5, mid=2.75, depth=1.05, turn=-8, why='the lamps further down the bridge, still up')
sky.put('linear-lamp', X=1.9, W=1.5, mid=2.75, depth=1.1, turn=8)
sky.see('sign', 77, 33, 17, depth=-0.3, turn=-8, why='the wet floor sign, big in the other corner')
sky.see('exit-light', 0, -37.5, 15, depth=0.3, why='over the tower door')
sky.put('bolts', X=0.74, W=0.16, on=0, depth=0.3, flip=True)
# the lamps, 1.5 m each, torn loose at one end and swinging down over them, a burst of sparks at each low end
sky.put('lamp-torn', X=-0.64, W=1.25, mid=2.14, depth=0.14)
sky.put('lamp-torn', X=0.64, W=1.25, mid=2.14, depth=0.141, flip=True)
sky.put('fx-sparks', X=-1.25, W=0.65, mid=1.56, depth=0.12, turn=20)
sky.put('fx-sparks', X=1.25, W=0.65, mid=1.56, depth=0.121, turn=-20, flip=True)
# the two leads, falling back from the middle. Their feet are the lowest thing in each picture
sky.see('sam-guard', -46, 12, h=64, depth=-0.08, why='Sam, an arm out behind him, keeping people back from the crack')
sky.see('tanu-kneel', 45, 21, h=48, depth=-0.081, why='Tanu, down on one knee with her phone as a torch, reading the floor')
sky.put('bolts', X=-0.6, W=0.22, on=0, depth=-0.05, why='sheared, at the foot of the pane')
# glass, flying out of the hole toward us: small by the pane, large as it nears the eye
sky.raw('fx-glass', -15, 13, 34, -0.06, 15, why='the burst, low and left of the hole so the way through stays open')
sky.raw('fx-glass', 14, -13, 28, -0.07, 190, flip=True)
for name, x, y, W, depth, turn in [
    ('shard-4', -13, -7, 0.10, -0.10, 20), ('shard-6', 12, 9, 0.09, -0.10, -40), ('shard-2', -9, 13, 0.12, -0.11, 70), ('shard-8', 14, -10, 0.10, -0.12, 130),
    ('shard-1', -24, -12, 0.13, -0.25, -25), ('shard-3', 22, -19, 0.11, -0.26, 60), ('shard-7', 27, 14, 0.13, -0.28, -70), ('shard-2', -25, 19, 0.12, -0.3, 200),
]:
    k = 1 + depth   # x, y above are where it is seen; the layer stands that much nearer the line of flight
    sky.raw(name, x * k, y * k, W * 40, depth, turn)
# and the nearest of it, about to pass us: the same burst again, larger and thinner, at the corners
sky.raw('fx-glass', -30 * 0.6, 27 * 0.6, 44 * 0.6, -0.4, -30, why='glass about to pass us')
sky.raw('fx-glass', 34 * 0.5, 30 * 0.5, 50 * 0.5, -0.5, 140, flip=True)
sky.put('bolt-cover', X=0.42, W=0.1, mid=0.42, depth=-0.35, turn=25)
sky.raw('pebble', -12 * 0.4, 9 * 0.4, 0.09 * 40, -0.6, -20, why='what started it, nearest of all')
sky.put('bolts', X=1.05, W=0.2, mid=0.3, depth=-0.45, turn=140, why='and one more shearing off toward us')
sky.put('tangle', X=-0.86, W=0.3, mid=0.42, depth=-0.6, turn=20, why='the thread')

# ------------------------------------------------------------------------------------------------
# 2. The kitchen. Water has reached the strip on the counter and the pot rack is coming down, pots everywhere.
#    The lift at the back is the way through.
# ------------------------------------------------------------------------------------------------
kit = Scene('kitchen', U=40, cam=1.42, note='2. The kitchen: through the lift, under the pots')
LIFT_W = 56                                # 1.4 m of frame round a 2.1 m door
lift_h = LIFT_W * aspect('lift')
lift_y = kit.cam * kit.U - lift_h / 2      # standing on the floor
kit.raw('lift', 0, lift_y, LIFT_W, 0, why='the lift, standing on the floor. Its open doors are the way through')
k = LIFT_W / 44                            # the doorway was measured on the lift drawn 44 wide
kit.door = {'x': 0, 'y': round(lift_y + 5.4 * k, 1), 'w': round(26.5 * k, 1), 'h': round(55.5 * k, 1)}
kit.put('rack', X=-2.3, W=1.2, mid=2.25, depth=0.8, why='the racks either side, still up')
kit.put('rack', X=2.3, W=1.2, mid=2.25, depth=0.801, flip=True)
kit.put('steam-pipe', X=-2.6, W=0.5, mid=2.3, depth=0.3, flip=True, why='the pipes the steam comes from, one each side')
kit.put('steam-pipe', X=2.6, W=0.5, mid=2.3, depth=0.301)
kit.put('fx-steam', X=-1.75, W=1.5, mid=2.0, depth=0.28, turn=-160, flip=True, why='steam, let go across the room from both')
kit.put('fx-steam', X=1.75, W=1.5, mid=2.0, depth=0.281, turn=160)
kit.put('copper-pot', X=-1.05, W=0.28, mid=2.2, depth=0.15, turn=-15, flip=True)
kit.put('copper-pot', X=1.05, W=0.28, mid=2.2, depth=0.151, turn=15)
kit.see('copper-pot', -70, -27, 26, depth=-0.1, turn=-24, why='two big pots off the rack, one each side, over their heads')
kit.see('copper-pot', 70, -27, 26, depth=-0.101, turn=24, flip=True)
# the two of them behind the counter, either side of the lift: Sam taking the steel jug of water away from the strip,
# Tanu with the strip's plug pulled out in her hand
kit.put('sam-jug', X=-0.94, H=1.8, on=0.05, depth=-0.2, why='Sam, carrying the water away from the strip')
kit.put('tanu-plug', X=1.0, H=1.72, on=0.1, depth=-0.201, why='Tanu, the plug pulled, its lead in her hand')
kit.put('rack-falling', X=0.0, W=1.7, mid=2.28, depth=-0.04, why='the rack, coming down between them')
kit.put('rack-peg', X=0.62, H=0.12, mid=2.15, depth=-0.3, turn=40, why='the peg that let go')
kit.put('copper-pot', X=-0.5, W=0.26, mid=1.2, depth=-0.14, turn=-50, why='two pots already off the rack, one each side of the doors')
kit.put('copper-pot', X=0.5, W=0.26, mid=1.2, depth=-0.141, turn=50, flip=True)
kit.put('skillet', X=-1.55, W=0.3, mid=2.0, depth=-0.3, turn=-50)
kit.put('steel-tray', X=1.55, W=0.45, mid=2.0, depth=-0.301, turn=35)
# the counter across the front, and what stands on it
kit.put('island', X=0, W=3.4, mid=0.263, depth=-0.3, why='the counter; its top is 0.93 m up')
kit.put('espresso-machine', X=-1.3, W=0.62, on=0.88, depth=-0.31)
kit.put('closed-roll', X=0.98, W=0.45, on=0.88, depth=-0.271)
kit.put('copper-pot', X=-0.85, W=0.26, on=0.88, depth=-0.27)
# nearest the front edge of the counter, so largest: the strip, where it starts
kit.put('power-strip', X=0.14, W=0.42, on=0.87, depth=-0.42, why='where it starts')
kit.put('iced-glass', X=-0.2, W=0.085, mid=0.915, depth=-0.41, turn=85, why='tipped over beside the strip')
kit.put('fx-water', X=-0.05, W=0.42, mid=0.99, depth=-0.43, why='the water that reached it')
kit.put('fx-sparks', X=0.27, W=0.55, mid=1.06, depth=-0.44)
kit.put('spice-jar', X=-0.55, W=0.06, on=0.88, depth=-0.28)
kit.put('toaster', X=1.37, W=0.32, on=0.88, depth=-0.309)
kit.put('tangle', X=0.9, W=0.3, mid=0.95, depth=-0.6, turn=-25, flip=True, why='the thread')

# ------------------------------------------------------------------------------------------------
# 3. The gym. A barbell collar, huge, in the middle: its ring is the way through. The room's kit stands round it in pairs.
# ------------------------------------------------------------------------------------------------
gym = Scene('gym', U=44, cam=0.85, note='3. The gym: through the ring of a barbell collar')
COLLAR_W = 56
collar_h = COLLAR_W * aspect('collar')
# the ring's hole is a little left of and below the picture's middle (measured on the cut-out). The collar is shown
# mirrored, its lever out to the left, so the hole is a little right of the middle and the lever is clear of Sam's bar
gym.raw('collar', -0.071 * COLLAR_W, 1 - 0.047 * collar_h, COLLAR_W, 0, flip=True, why='the collar. Its ring is the way through')
gym.door = {'shape': 'ellipse', 'x': 0, 'y': 1, 'w': round(0.571 * COLLAR_W * 0.95, 1), 'h': round(0.53 * collar_h * 0.95, 1)}
gym.see('spot-rail', -52, -41, 62, depth=0.25, turn=-4, why='the light rails, either side')
gym.see('spot-rail', 52, -41, 62, depth=0.251, turn=4, flip=True)
gym.see('speaker', -78, -30, 15, depth=0.3)
gym.see('speaker', 78, -30, 15, depth=0.301, flip=True)
gym.see('weight-stack', -70, 4, 34, depth=0.15)
gym.see('treadmill', 70, 12, 42, depth=0.12)
gym.see('platform', 0, 41, 104, depth=0.1)
gym.see('barbell', 0, 33, 92, depth=0.08)
gym.see('dumbbell-rack', -52, 33, 36, depth=-0.12)
gym.see('medicine-ball', 30, 38, 15, depth=-0.14, turn=30)
gym.see('shaker', 44, 38, 5, depth=-0.12)
gym.see('flask', -24, 43, 9, depth=-0.16, turn=90, why="Joel's flask, rolling")
gym.see('phone', 18, 45, 5, depth=-0.16, turn=80)
gym.see('rail-falling', -70, -24, h=44, depth=-0.3, turn=-12, flip=True, why='one rail already loose, near us')
gym.see('fx-sparks', -54, -41, 22, depth=-0.3, turn=-40, flip=True)
# the two of them either side of the collar: Tanu lighting the loose rail with her torch, Sam holding a bar up over his head
gym.see('tanu-torch', -44, 13, h=62, depth=-0.05, why='Tanu, her torch on the rail that has come loose')
gym.see('sam-rail', 47, 8, h=72, depth=-0.051, why='Sam, holding a bar up over his head')
gym.see('cotter-pin', -72, 40, 26, depth=-0.4, turn=35, why='what starts it here, nearest of all')
gym.see('tangle', 76, 43, 24, depth=-0.45, turn=15, why='the thread')

# ------------------------------------------------------------------------------------------------
# 4. The penthouse. The terrace door in the middle is the way through; the clock over it reads 11:11.
# ------------------------------------------------------------------------------------------------
pent = Scene('penthouse', U=40, cam=1.2, note='4. The penthouse: through the terrace door, under the clock')
DOOR_W = 58
door_h = DOOR_W * aspect('terrace-door')
pent.raw('terrace-door', 0, 3, DOOR_W, 0, why='the terrace door. Its glass is the way through')
pent.door = {'x': 0, 'y': 3, 'w': round(DOOR_W * 0.86, 1), 'h': round(door_h * 0.878, 1)}   # its two panes, which build.py cut out
pent.see('clock', 0, -40.5, 42, depth=-0.04, why='11:11')
pent.see('roof-bay', -62, -33, 40, depth=0.4)
pent.see('roof-bay', 62, -33, 40, depth=0.401, flip=True)
pent.see('winch', -80, -2, h=30, depth=0.2)
pent.see('winch', 80, -2, h=30, depth=0.201, flip=True)
pent.see('bar-stool', 50, 21, 21, depth=0.021, flip=True, why='by the bar; the one on the other side would stand behind the bucket')
pent.see('compact-steamer', -70, 20, 20, depth=-0.08)
pent.see('glass-bar', 70, 26, 32, depth=-0.08)
# the two of them behind the sofa, either side of the door: Sam carrying the ice bucket off the bar, Tanu reading her phone
pent.see('sam-bucket', -40, 6, h=66, depth=-0.1, why='Sam, taking the ice bucket across the room')
pent.see('tanu-phone', 40, 8, h=62, depth=-0.101, why='Tanu, reading her phone')
pent.see('bottle', 78, 6, h=17, depth=-0.091)
pent.see('sofa', 0, 45, 96, depth=-0.2, why='the sofa, near, across the bottom')
pent.see('sprinkler', -62, -40, 30, depth=-0.3, turn=-8, why='what starts it here')
pent.see('smoke-sensor', 62, -40, 24, depth=-0.3)
pent.see('notebook', -58, 43, 13, depth=-0.32, turn=-18)
pent.see('steel-coaster', 60, 44, 11, depth=-0.32)
pent.see('tangle', -80, 40, 24, depth=-0.45, turn=-20, why='the thread')

# ------------------------------------------------------------------------------------------------
# 5. The two leads, standing, under the penthouse's glass roof and the moon. Round them, large and cut off by the
#    edges of the screen, the things each room tried to kill with. This is where the flight comes to rest.
# ------------------------------------------------------------------------------------------------
hero = Scene('dome', U=40, cam=1.0, note='5. Sam and Tanu, standing: where it comes to rest')
hero.raw('dome-near', 0, 0, 186 * 1.6, 0.6, why='the roof and the moon, sharp, in front of its own blurred backdrop')
hero.see('tangle', 0, -6, 78, depth=0.3, why='the thread, large behind them')
# seen from the knee up, as tall as the screen: they are what the whole flight was coming to
hero.see('sam-stand', -19, 16, h=116, depth=-0.06, why='Sam, the red thread in his hand')
hero.see('tanu-stand', 19, 19, h=110, depth=-0.08, why='Tanu, half a step forward, torch in hand')
hero.see('lamp-torn', -64, -33, 58, depth=-0.3, turn=-10, why='the skywalk lamp')
hero.see('copper-pot', 70, -30, 34, depth=-0.3, turn=22, why='the kitchen pot')
hero.see('umbrella', -80, 14, 40, depth=-0.35, turn=200)
hero.see('rail-falling', 80, 12, h=52, depth=-0.35, turn=-14, why='the gym rail')
hero.see('spool', -56, 41, 24, depth=-0.4, turn=-14, why='the thread it all hangs by')
hero.see('cotter-pin', 58, 41, 26, depth=-0.4, turn=35)
hero.see('pebble', 36, 45, 9, depth=-0.3)
hero.see('bolts', -34, 45, 9, depth=-0.3, turn=30)
hero.see('shard-3', -42, -6, 5, depth=-0.2, turn=40)
hero.see('shard-6', 42, -10, 5, depth=-0.2, turn=-30)

scenes = [sky, kit, gym, pent, hero]

# the outline of the hole in the pane: kept from the plan it was traced for (tools/intro/split.py)
HOLE = os.path.join(HERE, 'hole.txt')
sky.door = {'d': open(HOLE).read().strip()}

with open(OUT, 'w') as f:
    f.write('// Written by tools/intro/stage.py from the five worlds set out there. Change the scenes there and run it\n'
            '// again; do not edit this file. x, y and w are in units of which 100 make the shorter side of the screen.\n'
            "const pic = (name) => `/intro/${name}.webp`;\n\nexport const worlds = [\n" + '\n'.join(s.js() for s in scenes) + '\n];\n')
print('wrote', os.path.relpath(OUT), '|', sum(len(s.layers) for s in scenes), 'placements,',
      len({l['name'] for s in scenes for l in s.layers} | {s.backdrop for s in scenes}), 'pictures')
used = {l['name'] for s in scenes for l in s.layers} | {s.backdrop for s in scenes}
spare = sorted(f[:-5] for f in os.listdir(PICS) if f.endswith('.webp') and f[:-5] not in used)
if spare:
    print('in public/intro but in no scene:', ' '.join(spare))
if CHECK:
    for s in scenes:
        s.report()
