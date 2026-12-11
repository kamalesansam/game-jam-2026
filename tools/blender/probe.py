import bpy, sys
bpy.ops.wm.read_factory_settings(use_empty=True)
s = bpy.context.scene
print('ENGINES', [e.identifier for e in type(s.render).bl_rna.properties['engine'].enum_items])
m = bpy.data.materials.new('t'); m.use_nodes = True
b = [n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'][0]
print('PRINCIPLED', [i.name for i in b.inputs])
print('GLTF', hasattr(bpy.ops.import_scene, 'gltf'))
try:
    p = bpy.context.preferences.addons['cycles'].preferences
    print('DEVTYPES', [d.identifier for d in type(p).bl_rna.properties['compute_device_type'].enum_items])
    p.compute_device_type = 'METAL'
    p.get_devices() if hasattr(p, 'get_devices') else p.refresh_devices()
    print('DEVICES', [(d.name, d.type, d.use) for d in p.devices])
except Exception as e:
    print('CYCLES PREF ERR', e)
print('VIEW', [e.identifier for e in type(s.view_settings).bl_rna.properties['view_transform'].enum_items])
print('LOOKS', [e.identifier for e in type(s.view_settings).bl_rna.properties['look'].enum_items][:12])
print('DENOISERS', [e.identifier for e in type(s.cycles).bl_rna.properties['denoiser'].enum_items])
w = bpy.data.worlds.new('w'); w.use_nodes = True
print('WORLDNODES', [n.bl_idname for n in w.node_tree.nodes])
print('LIGHT', [e.identifier for e in bpy.types.Light.bl_rna.properties['type'].enum_items])
print('SPOTPROPS', [p for p in dir(bpy.types.SpotLight) if not p.startswith('_')][:60])
