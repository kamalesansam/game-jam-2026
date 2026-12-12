"""
stage.py: sets the opening's three scenes and writes them out as src/intro/worlds.js.

Each scene is one moment of a premonition, laid out as a real room, in metres:

  X      how far left (-) or right (+) of the middle a thing is
  on     how high its lowest point is above the floor (0 stands on the floor, 0.93 on the counter)
  mid    or: how high its middle is, for things in the air or turned on their side
  W      how wide it really is (or H: how tall)
  depth  how far behind (+) or in front of (-) the two leads' plane it is; 1 is about 2.7 m

Nothing is sized by eye. A thing's size on screen comes from its real size and how near it is, and
where it sits comes from the floor it stands on, so near things are large and low in the frame and
far things small and high, as in a photograph. What matters most to the moment is put nearest or
in the middle; set dressing is far. The engine (intro.js) does the perspective: it draws a layer
at 1 / (1 + depth) of its size, about the line of flight.

Each scene has U (units per metre at depth 0; 100 units is the shorter side of the screen) and cam
(the height of the eye). The hero of a scene, the picture with the hole the flight goes through,
is given in the engine's own units, because its doorway is measured from it.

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
# 1. The skywalk. The pebble has gone through the pane and the floor is going. Both leads are thrown
#    backwards, reaching for each other; the lamps tear loose over their heads; glass flies out at us.
# ------------------------------------------------------------------------------------------------
sky = Scene('skywalk', U=40, cam=0.88, note='1. The skywalk: the pane goes, and the lamps come down')
sky.raw('glass', -2.5, 1.9, 36, 0, why='the pane, standing on the floor. Its hole is the way through')
sky.put('arch', X=0, W=2.5, on=0, depth=0.45, why='the tower door behind the pane')
sky.put('handrail', X=-2.4, W=1.3, on=0, depth=0.3)
sky.put('handrail', X=2.4, W=1.3, on=0, depth=0.32, flip=True)
sky.put('umbrella', X=-3.0, W=1.0, mid=0.42, depth=0.62, turn=158, why='dropped, upturned on the floor by the rail')
sky.put('linear-lamp', X=-1.9, W=1.5, mid=2.75, depth=1.05, turn=-8, why='the lamps further down the bridge, still up')
sky.put('linear-lamp', X=1.9, W=1.5, mid=2.75, depth=1.1, turn=8)
sky.put('sign', X=2.78, W=0.3, mid=0.16, depth=0.5, turn=82, why='knocked flat')
sky.put('bolts', X=0.74, W=0.16, on=0, depth=0.3, flip=True)
# the lamps, 1.5 m each, torn loose at one end and swinging down over them, a burst of sparks at each low end
sky.put('lamp-torn', X=-0.64, W=1.25, mid=2.14, depth=0.14)
sky.put('lamp-torn', X=0.64, W=1.25, mid=2.14, depth=0.141, flip=True)
sky.put('fx-sparks', X=-1.25, W=0.65, mid=1.56, depth=0.12, turn=20)
sky.put('fx-sparks', X=1.25, W=0.65, mid=1.56, depth=0.121, turn=-20, flip=True)
# the two leads, falling back from the middle. Their feet are the lowest thing in each picture
sky.put('sam-fall', X=-1.2, H=1.6, on=0, depth=-0.08)
sky.put('tanu-fall', X=1.2, H=1.55, on=0, depth=-0.081)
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
# 2. The kitchen. Water has reached the strip on the counter, and the pot rack comes down. The leads
#    Tanu is thrown back from the strip and Sam dives across to pull her clear. The lift at the back is the way through.
# ------------------------------------------------------------------------------------------------
kit = Scene('kitchen', U=40, cam=1.42, note='2. The kitchen: the strip sparks, and the pot rack comes down')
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
kit.put('sam-dive', X=-1.15, W=1.8, mid=1.36, depth=-0.08, why='Sam, diving across to pull her clear')
kit.put('tanu-recoil', X=1.15, H=1.58, on=0.3, depth=-0.081, why='Tanu, thrown back from the strip as it goes')
kit.put('rack-falling', X=0.0, W=1.25, mid=2.3, depth=-0.04, why='the rack, coming down between them')
kit.put('rack-peg', X=0.62, H=0.12, mid=2.15, depth=-0.3, turn=40, why='the peg that let go')
kit.put('copper-pot', X=-0.5, W=0.26, mid=1.2, depth=-0.14, turn=-50, why='two pots already off the rack, one each side of the doors')
kit.put('copper-pot', X=0.5, W=0.26, mid=1.2, depth=-0.141, turn=50, flip=True)
kit.put('skillet', X=-1.55, W=0.3, mid=2.0, depth=-0.3, turn=-50)
kit.put('steel-tray', X=1.55, W=0.45, mid=2.0, depth=-0.301, turn=35)
# the counter across the front, and what stands on it
kit.put('island', X=0, W=3.4, mid=0.263, depth=-0.3, why='the counter; its top is 0.93 m up')
kit.put('espresso-machine', X=-1.3, W=0.62, on=0.88, depth=-0.31)
kit.put('closed-roll', X=0.85, W=0.45, on=0.88, depth=-0.271)
kit.put('copper-pot', X=-0.85, W=0.26, on=0.88, depth=-0.27)
# nearest the front edge of the counter, so largest: the strip, where it starts
kit.put('power-strip', X=0.14, W=0.42, on=0.87, depth=-0.42, why='where it starts')
kit.put('iced-glass', X=-0.2, W=0.085, mid=0.915, depth=-0.41, turn=85, why='tipped over beside the strip')
kit.put('fx-water', X=-0.05, W=0.42, mid=0.99, depth=-0.43, why='the water that reached it')
kit.put('fx-sparks', X=0.27, W=0.55, mid=1.06, depth=-0.44)
kit.put('spice-jar', X=-0.55, W=0.06, on=0.88, depth=-0.28)
kit.put('toaster', X=1.3, W=0.32, on=0.88, depth=-0.309)
kit.put('tangle', X=0.9, W=0.3, mid=0.95, depth=-0.6, turn=-25, flip=True, why='the thread')

# ------------------------------------------------------------------------------------------------
# 3. The gym, where the view comes to rest. The light rail has torn loose over the lifting platform,
#    Sam has dropped to one knee under it and Tanu dives in to shove him clear.
# ------------------------------------------------------------------------------------------------
gym = Scene('gym', U=44, cam=0.85, note='3. The gym: the light rail tears loose over the platform')
gym.raw('gym-near', 12, 6, 350, 0.6, why='the room itself, sharp, in front of its own blurred backdrop')
gym.put('spot-rail', X=-2.0, W=1.6, mid=2.6, depth=0.6, turn=-4, why='the rails either side, still up')
gym.put('spot-rail', X=2.0, W=1.6, mid=2.6, depth=0.601, turn=4, flip=True)
gym.put('platform', X=0, W=2.4, on=-0.25, depth=0.45)
gym.put('barbell', X=0, W=2.0, on=0.02, depth=0.42)
gym.put('shaker', X=0.22, W=0.09, on=0, depth=0.4)
gym.put('weight-stack', X=-2.75, W=0.95, on=0, depth=0.35)
gym.put('treadmill', X=2.7, W=0.85, on=0, depth=0.3)
gym.put('medicine-ball', X=0.6, W=0.36, on=0, depth=0.3, turn=30)
gym.put('spool', X=-0.22, W=0.12, on=0.1, depth=0.31, why='the thread')
gym.put('phone', X=-0.62, W=0.075, mid=0.04, depth=0.25, turn=80)
gym.put('flask', X=-0.4, W=0.075, mid=0.04, depth=0.22, turn=90, why="Joel's flask, rolling")
gym.put('sam-duck', X=-1.0, H=1.36, on=0, depth=-0.08, why='Sam, down on one knee under the rail')
gym.put('tanu-dive', X=0.97, W=1.74, mid=0.86, depth=-0.081, why='Tanu, diving in to shove him out from under it')
gym.put('rail-falling', X=0.0, H=1.5, mid=1.6, depth=-0.06, why='the rail, coming down between them')
gym.put('fx-sparks', X=0.42, W=0.6, mid=2.02, depth=-0.09, turn=40)
gym.put('collar', X=0.3, W=0.09, mid=0.62, depth=-0.5, turn=30)
gym.raw('cotter-pin', -9 * 0.4, 12 * 0.4, 0.157 * 44, -0.6, 35, why='what started it, nearest of all')
gym.put('tangle', X=-0.98, W=0.3, mid=0.42, depth=-0.6, turn=15, why='the thread')

scenes = [sky, kit, gym]

# the outline of the hole in the pane: kept from the plan it was traced for (tools/intro/split.py)
HOLE = os.path.join(HERE, 'hole.txt')
sky.door = {'d': open(HOLE).read().strip()}

with open(OUT, 'w') as f:
    f.write('// Written by tools/intro/stage.py from the three scenes set out there, in metres. Change the scenes there and run it\n'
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
