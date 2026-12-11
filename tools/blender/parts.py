"""Built-in furniture modelled as real shapes: cabinet runs with separate doors and handles, a commercial canopy hood
with baffle filters, and steel wall panels with seams. Everything is made of separate, bevelled pieces with shadow gaps,
because flat boxes are what make a room look fake."""
import bpy, math
from lib import box, cylinder, link, collider, SHELL

PI = math.pi


def _handle(name, pos, length, mat, axis='x', proud=0.032, face=(0, -1, 0)):
    """A bar pull on two standoffs. face: the outward direction of the front it sits on."""
    fx, fy = face[0], face[1]
    cx, cy, cz = pos[0] + fx * proud, pos[1] + fy * proud, pos[2]
    if axis == 'z':
        cylinder(name, 0.006, length, (cx, cy, cz), mat, verts=12)
        ends = [(0, 0, length / 2 - 0.02), (0, 0, -length / 2 + 0.02)]
    else:
        along = (1, 0) if abs(fy) > 0 else (0, 1)
        rot = (0, PI / 2, 0) if along == (1, 0) else (PI / 2, 0, 0)
        cylinder(name, 0.006, length, (cx, cy, cz), mat, rot=rot, verts=12)
        e = length / 2 - 0.02
        ends = [(along[0] * e, along[1] * e, 0), (-along[0] * e, -along[1] * e, 0)]
    for i, (dx, dy, dz) in enumerate(ends):
        rot = (PI / 2, 0, 0) if abs(fy) > 0 else (0, PI / 2, 0)
        cylinder(f'{name}_post{i}', 0.004, proud, (pos[0] + fx * proud / 2 + dx, pos[1] + fy * proud / 2 + dy, cz + dz), mat, rot=rot, verts=8)


def cabinet_island(name, centre, size, top, m_body, m_front, m_metal, m_top, bays=5, top_thick=0.03):
    """An island of base cabinets under a stone top. size = (length along X, depth along Y). top = height of the worktop."""
    cx, cy = centre
    L, Dp = size
    kick, gap, th = 0.10, 0.003, 0.018
    collider(name, centre, (L + 0.04, Dp + 0.04), top)
    body_h = top - top_thick - kick
    # carcass and recessed plinth
    box(f'{name}_carcass', (L - 2 * th, Dp - 2 * th, body_h), (cx, cy, kick + body_h / 2), m_body)
    box(f'{name}_plinth', (L - 0.12, Dp - 0.12, kick), (cx, cy, kick / 2), m_metal, bevel=0.002)
    # worktop with a small overhang and an eased edge
    box(f'{name}_top', (L + 0.04, Dp + 0.04, top_thick), (cx, cy, top - top_thick / 2), m_top, bevel=0.004)
    bay = (L - 2 * th) / bays
    drawer_h = 0.17
    for side, fy in (('s', -1), ('n', 1)):
        y_face = cy + fy * (Dp / 2 - th)
        for i in range(bays):
            x = cx - (L - 2 * th) / 2 + bay * (i + 0.5)
            # a drawer over a door, each a separate front with a shadow gap all round
            dz = kick + body_h - drawer_h / 2
            box(f'{name}_{side}_drawer{i}', (bay - 2 * gap, th, drawer_h - 2 * gap), (x, y_face + fy * th / 2, dz), m_front, bevel=0.0015)
            _handle(f'{name}_{side}_dh{i}', (x, y_face + fy * th, dz), 0.18, m_metal, axis='x', face=(0, fy, 0))
            door_h = body_h - drawer_h
            dzz = kick + door_h / 2
            box(f'{name}_{side}_door{i}', (bay - 2 * gap, th, door_h - 2 * gap), (x, y_face + fy * th / 2, dzz), m_front, bevel=0.0015)
            hx = x + (bay / 2 - 0.05) * (1 if i % 2 else -1)
            _handle(f'{name}_{side}_vh{i}', (hx, y_face + fy * th, kick + door_h - 0.14), 0.16, m_metal, axis='z', face=(0, fy, 0))
    for side, fx in (('w', -1), ('e', 1)):
        box(f'{name}_end_{side}', (th, Dp - 2 * gap, body_h - 2 * gap), (cx + fx * (L / 2 - th / 2), cy, kick + body_h / 2), m_front, bevel=0.0015)


def canopy_hood(name, x_wall, y0, y1, z0, m_steel, m_dark, m_filter, m_light, depth=1.0, height=0.6, lights=3):
    """A wall canopy hood on the east wall (the wall is at x = x_wall, the hood reaches out towards -X).
    Open underneath, with a bank of baffle filters at 45 degrees, a light shelf with recessed lamps and a duct to the ceiling."""
    xf = x_wall - depth
    prof = [(xf, z0), (xf, z0 + 0.14), (xf + 0.36, z0 + height), (x_wall, z0 + height), (x_wall, z0)]
    verts = [(px, y0, pz) for px, pz in prof] + [(px, y1, pz) for px, pz in prof]
    faces = [(i, i + 1, i + 6, i + 5) for i in range(4)] + [(0, 1, 2, 3, 4), (9, 8, 7, 6, 5)]
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.update()
    shell = link(bpy.data.objects.new(name, me)); shell.data.materials.append(m_steel)
    shell.data.uv_layers.new(name='UVMap')
    bpy.context.view_layer.objects.active = shell; shell.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.cube_project(cube_size=1.0, correct_aspect=False, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT'); shell.select_set(False)
    so = shell.modifiers.new('sheet', 'SOLIDIFY'); so.thickness = 0.004; so.offset = -1
    bv = shell.modifiers.new('bevel', 'BEVEL'); bv.width = 0.003; bv.segments = 2; bv.limit_method = 'ANGLE'
    SHELL.append(shell)
    # rolled lip round the open edge, and the light shelf across the front
    box(f'{name}_lip_f', (0.03, y1 - y0, 0.03), (xf + 0.015, (y0 + y1) / 2, z0 + 0.015), m_steel, bevel=0.004)
    box(f'{name}_shelf', (0.34, y1 - y0 - 0.02, 0.012), (xf + 0.2, (y0 + y1) / 2, z0 + 0.03), m_steel, bevel=0.002)
    # filter bank: frames with real slats, tilted back towards the wall
    n = max(2, round((y1 - y0 - 0.1) / 0.52))
    fw = (y1 - y0 - 0.1) / n
    tilt = math.radians(42)
    fx_c, fz_c, fh = x_wall - 0.30, z0 + 0.27, 0.56
    for i in range(n):
        yc = y0 + 0.05 + fw * (i + 0.5)
        frame = box(f'{name}_filter{i}', (0.02, fw - 0.012, fh), (fx_c, yc, fz_c), m_filter, bevel=0.003, rot=(0, tilt, 0))
        slats = int((fw - 0.05) / 0.026)
        for k in range(slats):
            ys = yc - (slats - 1) * 0.013 + k * 0.026
            box(f'{name}_slat{i}_{k}', (0.028, 0.012, fh - 0.05), (fx_c - 0.012 * math.cos(tilt), ys, fz_c - 0.012 * math.sin(tilt) * 0 - 0.0), m_steel, bevel=0.002, rot=(0, tilt, 0))
    box(f'{name}_trough', (0.07, y1 - y0 - 0.06, 0.035), (x_wall - 0.07, (y0 + y1) / 2, z0 + 0.03), m_steel, bevel=0.004)
    # inner back panel so the cavity reads dark, not see-through
    box(f'{name}_cavity', (depth - 0.5, y1 - y0 - 0.03, 0.01), (x_wall - 0.25, (y0 + y1) / 2, z0 + height - 0.03), m_dark)
    # recessed lamps in the light shelf
    spots = []
    for j in range(lights):
        yl = y0 + (y1 - y0) * (j + 0.5) / lights
        cylinder(f'downlight_{name}_{j}', 0.045, 0.008, (xf + 0.2, yl, z0 + 0.021), m_light, verts=20)
        bpy.ops.mesh.primitive_torus_add(major_radius=0.052, minor_radius=0.006, location=(xf + 0.2, yl, z0 + 0.022), major_segments=24, minor_segments=8)
        ring = bpy.context.active_object; ring.name = f'{name}_ring{j}'; ring.data.materials.append(m_steel); bpy.ops.object.shade_smooth()
        ring.data.uv_layers.new(name='UVMap') if 'UVMap' not in ring.data.uv_layers else None
        SHELL.append(ring)
        spots.append((xf + 0.2, yl, z0 + 0.012))
    # duct up into the ceiling
    box(f'{name}_duct', (0.5, 0.6, 3.6 - (z0 + height) + 0.02), (x_wall - 0.32, (y0 + y1) / 2, (3.6 + z0 + height) / 2), m_steel, bevel=0.004)
    box(f'{name}_collar', (0.56, 0.66, 0.05), (x_wall - 0.32, (y0 + y1) / 2, z0 + height + 0.025), m_steel, bevel=0.004)
    return spots


def steel_panels(name, x, y0, y1, z0, z1, mat, panel=1.0, facing=-1):
    """Sheet steel wall cladding in panels with visible seams and corner fixings, on a wall at X = x."""
    n = max(1, round((y1 - y0) / panel))
    pw = (y1 - y0) / n
    for i in range(n):
        yc = y0 + pw * (i + 0.5)
        box(f'{name}_{i}', (0.004, pw - 0.004, z1 - z0 - 0.004), (x + facing * 0.004, yc, (z0 + z1) / 2), mat, bevel=0.0008)
        for dy in (-pw / 2 + 0.03, pw / 2 - 0.03):
            for z in (z0 + 0.03, z1 - 0.03):
                cylinder(f'{name}_fix{i}_{dy:.2f}_{z:.2f}', 0.005, 0.004, (x + facing * 0.007, yc + dy, z), mat, rot=(0, PI / 2, 0), verts=10)


def flame_ring(name, pos, radius, mat, count=14):
    """A ring of small gas flames on a burner."""
    for k in range(count):
        a = 2 * PI * k / count
        bpy.ops.mesh.primitive_cone_add(vertices=6, radius1=0.006, radius2=0.0, depth=0.022,
                                        location=(pos[0] + math.cos(a) * radius, pos[1] + math.sin(a) * radius, pos[2] + 0.011))
        o = bpy.context.active_object; o.name = f'{name}_{k}'; o.data.materials.append(mat)
        o.visible_shadow = False
        if 'UVMap' not in o.data.uv_layers: o.data.uv_layers.new(name='UVMap')
        SHELL.append(o)


def work_table(name, centre, length, depth, mat, top=0.9, axis='x', upstand=True, wall_side=1):
    """A commercial stainless work table: bullnosed top, upstand at the wall, round legs on feet and an undershelf with a lip.
    axis: 'x' if the long side runs along X, 'y' if along Y. wall_side: +1 or -1, the side the upstand is on."""
    cx, cy = centre
    sx, sy = (length, depth) if axis == 'x' else (depth, length)
    collider(name, centre, (sx, sy), top)
    box(f'{name}_top', (sx, sy, 0.04), (cx, cy, top - 0.02), mat, bevel=0.012)
    box(f'{name}_apron', (sx - 0.06, sy - 0.06, 0.05), (cx, cy, top - 0.065), mat, bevel=0.003)
    if upstand:
        if axis == 'x':
            box(f'{name}_upstand', (sx, 0.018, 0.11), (cx, cy + wall_side * (sy / 2 - 0.009), top + 0.055), mat, bevel=0.005)
        else:
            box(f'{name}_upstand', (0.018, sy, 0.11), (cx + wall_side * (sx / 2 - 0.009), cy, top + 0.055), mat, bevel=0.005)
    inset = 0.06
    for i, (dx, dy) in enumerate(((-1, -1), (1, -1), (-1, 1), (1, 1))):
        lx, ly = cx + dx * (sx / 2 - inset), cy + dy * (sy / 2 - inset)
        cylinder(f'{name}_leg{i}', 0.021, top - 0.09, (lx, ly, (top - 0.09) / 2 + 0.03), mat, verts=20)
        cylinder(f'{name}_foot{i}', 0.028, 0.03, (lx, ly, 0.015), mat, verts=20)
        cylinder(f'{name}_gusset{i}', 0.03, 0.06, (lx, ly, top - 0.11), mat, verts=20)
    box(f'{name}_shelf', (sx - 0.1, sy - 0.1, 0.02), (cx, cy, 0.28), mat, bevel=0.006)
    for s in (-1, 1):
        if axis == 'x':
            box(f'{name}_shelf_lip{s}', (sx - 0.1, 0.012, 0.035), (cx, cy + s * (sy / 2 - 0.056), 0.297), mat, bevel=0.003)
        else:
            box(f'{name}_shelf_lip{s}', (0.012, sy - 0.1, 0.035), (cx + s * (sx / 2 - 0.056), cy, 0.297), mat, bevel=0.003)


def _ring(name, r, minor, pos, mat, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_torus_add(major_radius=r, minor_radius=minor, location=pos, rotation=rot, major_segments=40, minor_segments=10)
    o = bpy.context.active_object; o.name = name; o.data.materials.append(mat); bpy.ops.object.shade_smooth()
    if 'UVMap' not in o.data.uv_layers: o.data.uv_layers.new(name='UVMap')
    SHELL.append(o)
    return o


def espresso_urn(name, pos, m_copper, m_brass, m_steel, m_black, facing=0.0, height=0.5):
    """An upright copper lever espresso machine, the kind in the reference picture: a banded copper boiler on a base,
    a domed lid with a finial, a group head with its portafilter on one side, a steam wand and a pressure gauge.
    pos = centre of the base on the counter. facing = angle (about Z) the group head points to."""
    x, y, z = pos
    k = height / 0.5
    c, s = math.cos(facing), math.sin(facing)
    at = lambda fwd, side, up: (x + (c * fwd - s * side) * k, y + (s * fwd + c * side) * k, z + up * k)
    cylinder(f'{name}_base', 0.15 * k, 0.03 * k, at(0, 0, 0.015), m_copper, verts=48)
    cylinder(f'{name}_plinth', 0.128 * k, 0.03 * k, at(0, 0, 0.045), m_brass, verts=48)
    cylinder(f'{name}_boiler', 0.115 * k, 0.33 * k, at(0, 0, 0.225), m_copper, verts=64)
    for i, h in enumerate((0.075, 0.2, 0.375)):
        _ring(f'{name}_band{i}', 0.116 * k, 0.006 * k, at(0, 0, h), m_brass)
    cylinder(f'{name}_shoulder', 0.122 * k, 0.018 * k, at(0, 0, 0.398), m_brass, verts=48)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.112 * k, location=at(0, 0, 0.405), segments=48, ring_count=24)
    dome = bpy.context.active_object; dome.name = f'{name}_dome'; dome.scale = (1, 1, 0.55); dome.data.materials.append(m_copper); bpy.ops.object.shade_smooth()
    if 'UVMap' not in dome.data.uv_layers: dome.data.uv_layers.new(name='UVMap')
    SHELL.append(dome)
    cylinder(f'{name}_finial_stem', 0.012 * k, 0.04 * k, at(0, 0, 0.482), m_brass, verts=16)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.022 * k, location=at(0, 0, 0.515), segments=20, ring_count=12)
    fin = bpy.context.active_object; fin.name = f'{name}_finial'; fin.data.materials.append(m_brass); bpy.ops.object.shade_smooth(); SHELL.append(fin)
    # group head: an arm out of the boiler, the group under its end, the portafilter with a black handle
    cylinder(f'{name}_arm', 0.034 * k, 0.11 * k, at(0.165, 0, 0.27), m_brass, rot=(0, math.pi / 2, facing), verts=24)
    cylinder(f'{name}_group', 0.04 * k, 0.07 * k, at(0.21, 0, 0.245), m_steel, verts=28)
    cylinder(f'{name}_filter', 0.036 * k, 0.03 * k, at(0.21, 0, 0.195), m_steel, verts=28)
    cylinder(f'{name}_spout', 0.008 * k, 0.03 * k, at(0.21, 0, 0.168), m_steel, verts=12)
    cylinder(f'{name}_handle', 0.013 * k, 0.13 * k, at(0.21, -0.09, 0.2), m_black, rot=(math.pi / 2, 0, facing), verts=16)
    # the lever on top of the group, raised
    cylinder(f'{name}_lever', 0.008 * k, 0.2 * k, at(0.2, 0, 0.36), m_steel, rot=(0, 0.25, facing), verts=12)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.02 * k, location=at(0.225, 0, 0.46), segments=16, ring_count=10)
    kn = bpy.context.active_object; kn.name = f'{name}_lever_knob'; kn.data.materials.append(m_black); bpy.ops.object.shade_smooth(); SHELL.append(kn)
    # drip tray under the group, steam wand at the side, pressure gauge and sight glass on the front
    box(f'{name}_drip', (0.15 * k, 0.13 * k, 0.018 * k), at(0.2, 0, 0.039), m_steel, bevel=0.004 * k, rot=(0, 0, facing))
    cylinder(f'{name}_wand', 0.005 * k, 0.17 * k, at(0.06, 0.135, 0.2), m_steel, rot=(0.35, 0, facing), verts=10)
    cylinder(f'{name}_wand_valve', 0.016 * k, 0.03 * k, at(0.05, 0.118, 0.29), m_brass, rot=(math.pi / 2, 0, facing), verts=16)
    cylinder(f'{name}_gauge', 0.03 * k, 0.014 * k, at(0.1, -0.058, 0.33), m_brass, rot=(0, math.pi / 2, facing - 0.52), verts=24)
    cylinder(f'{name}_sight', 0.006 * k, 0.16 * k, at(0.105, 0.05, 0.22), m_steel, verts=10)


def reach_in(name, x_wall, y0, y1, m_body, m_door, m_handle, depth=0.8, height=2.05, doors=2, facing=-1):
    """A commercial reach-in refrigerator against a wall at X = x_wall: a steel carcass on legs with full-height doors,
    each with a long vertical handle and a louvred top panel. facing = -1 if it faces -X."""
    xc = x_wall + facing * depth / 2
    yc, w = (y0 + y1) / 2, y1 - y0
    collider(name, (xc, yc), (depth, w), height)
    box(f'{name}_body', (depth - 0.02, w, height - 0.12), (xc + facing * -0.01, yc, 0.12 + (height - 0.12) / 2), m_body, bevel=0.006)
    for i, (dx, dy) in enumerate(((-1, -1), (1, -1), (-1, 1), (1, 1))):
        cylinder(f'{name}_leg{i}', 0.025, 0.12, (xc + dx * (depth / 2 - 0.07), yc + dy * (w / 2 - 0.07), 0.06), m_handle, verts=14)
    xf = x_wall + facing * depth
    top_h = 0.26
    box(f'{name}_louvre', (0.012, w - 0.03, top_h - 0.03), (xf + facing * 0.006, yc, height - top_h / 2), m_door, bevel=0.002)
    for k in range(7):
        box(f'{name}_slat{k}', (0.01, w - 0.12, 0.012), (xf + facing * 0.014, yc, height - top_h + 0.045 + k * 0.03), m_handle, bevel=0.002, rot=(0, 0.5 * -facing, 0))
    dw = (w - 0.02) / doors
    door_h = height - top_h - 0.14
    for i in range(doors):
        yd = y0 + 0.01 + dw * (i + 0.5)
        box(f'{name}_door{i}', (0.035, dw - 0.012, door_h), (xf + facing * 0.018, yd, 0.13 + door_h / 2), m_door, bevel=0.004)
        hy = yd + (dw / 2 - 0.07) * (1 if i % 2 == 0 else -1)
        box(f'{name}_handle{i}', (0.03, 0.022, 0.5), (xf + facing * 0.055, hy, 0.13 + door_h * 0.52), m_handle, bevel=0.006)
        for hz in (-0.22, 0.22):
            box(f'{name}_hstand{i}_{hz}', (0.03, 0.018, 0.03), (xf + facing * 0.036, hy, 0.13 + door_h * 0.52 + hz), m_handle, bevel=0.003)
