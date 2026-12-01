---
name: vaiana-blender-models
description: Use when the user wants a custom 3D model (prop, building, vehicle, weapon, creature, pet, decoration) made with Blender, or when Roblox parts and generated meshes do not look good enough. Covers modeling with bpy in headless Blender, clean cartoon/low-poly style, moving parts, preview renders and getting the model into Studio.
---

# 3D models with headless Blender

Blender runs without a window: you write a Python script, run it, look at the preview image, fix, repeat. It costs nothing and gives clean, consistent models.

## Files

- Script: `blender/scripts/<name>.py`
- Outputs: `blender/exports/<name>.fbx` and `blender/exports/<name>.png` (preview)
- Run: `blender --background --python blender/scripts/<name>.py`
- Only `bpy`, `bmesh`, `mathutils`, `math` and the standard library. No network, no system calls.

## Script skeleton

```python
import bpy, math, os
from mathutils import Vector

NAME = "Lantern"
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "exports")
os.makedirs(OUT, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)  # always start from an empty scene

def mat(name, rgb, rough=0.6, metal=0.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*rgb, 1)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    m.diffuse_color = (*rgb, 1)  # color shown in the preview render
    return m

def finish(obj, material, bevel=0.04):
    obj.data.materials.append(material)
    if bevel > 0:  # soft edges = "pro" cartoon look
        b = obj.modifiers.new("Bevel", "BEVEL"); b.width = bevel; b.segments = 2
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    bpy.ops.object.shade_smooth_by_angle() if hasattr(bpy.ops.object, "shade_smooth_by_angle") else bpy.ops.object.shade_smooth()
    obj.select_set(False)
    return obj

# --- build the model here (1 Blender unit = 1 stud, Y up in Roblox = Z up in Blender) ---
bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.6, depth=0.3, location=(0, 0, 0.15))
base = finish(bpy.context.object, mat("Metal", (0.15, 0.15, 0.18), 0.4, 0.8)); base.name = "Base"

# --- preview render ---
scene = bpy.context.scene
scene.render.engine = "BLENDER_WORKBENCH"
scene.display.shading.light = "STUDIO"
scene.display.shading.color_type = "MATERIAL"
scene.render.resolution_x = scene.render.resolution_y = 768
objs = [o for o in scene.objects if o.type == "MESH"]
pts = [o.matrix_world @ Vector(c) for o in objs for c in o.bound_box]
center = sum(pts, Vector()) / len(pts)
radius = max((p - center).length for p in pts)
cam_data = bpy.data.cameras.new("Cam"); cam = bpy.data.objects.new("Cam", cam_data)
scene.collection.objects.link(cam); scene.camera = cam
cam.location = center + Vector((1.6, -1.6, 1.1)) * radius * 1.6
cam.rotation_euler = (center - cam.location).to_track_quat("-Z", "Y").to_euler()
scene.render.filepath = os.path.join(OUT, NAME + ".png")
bpy.ops.render.render(write_still=True)
cam.select_set(False); bpy.data.objects.remove(cam)

# --- export ---
bpy.ops.export_scene.fbx(filepath=os.path.join(OUT, NAME + ".fbx"), use_selection=False,
    object_types={"MESH"}, apply_unit_scale=True, apply_scale_options="FBX_SCALE_ALL",
    axis_forward="-Z", axis_up="Y", mesh_smooth_type="FACE", path_mode="COPY", embed_textures=True)
print("DONE", NAME)
```

## Style rules (what makes models look good)

- Build from simple primitives (cube, cylinder, sphere, cone, torus) + modifiers (Bevel, Solidify, Array, Mirror, Subdivision level 1 for organic shapes). Keep it low-poly: under ~5 000 triangles for a prop, under 10 000 for a big model.
- Exaggerated cartoon proportions read better in Roblox than realism: chunky shapes, thick outlines through dark accent materials, big readable silhouettes.
- 3 to 6 materials max, flat colors from one palette, roughness 0.5-0.8. Metal only for real metal.
- Origin of the whole model at the bottom center, sitting on Z = 0. Real size in studs (a sword ≈ 4 studs, a chair ≈ 3, a car ≈ 14 long).
- Name every object (`Body`, `Wheel_FL`, `Rotor`). Each object becomes its own MeshPart in Roblox.
- **Moving parts** (wheels, doors, rotors, chests lids, wings) are separate objects with their origin exactly on the pivot (wheel center, hinge, rotor hub). Then they can be animated in Roblox with Motor6D/HingeConstraint/TweenService.
- Avoid: n-gons on curved surfaces, faces inside other faces, flipped normals (recalculate with `bpy.ops.mesh.normals_make_consistent` in edit mode), objects floating above the base.

## Always look at the preview

Open `blender/exports/<name>.png` with the Read tool after every run. Check proportions, colors, floating pieces, holes. Fix and re-run until it looks like something you would see in a popular Roblox game. Also read Blender's console output for errors.

## Getting the model into Roblox Studio

1. Load the official skill: `get_roblox_skill` with `rbx-import-asset`, and follow it. It uploads the FBX through `open_cloud_invoke` (POST `/assets/v1/assets`, `assetType: "Model"`, file field `fileContent`, scopes `asset:read`, `asset:write`), polls `/assets/v1/operations/{id}` until `done`, then inserts it with `insert_asset`.
2. If the upload is refused (403 or the folder is not approved), tell the user, in their language, to open Studio > Assistant settings > MCP Permissions, allow the asset scopes and approve the project's `blender/exports` folder. As a fallback, give them the full path of the FBX and tell them to use File > Import 3D in Studio.
3. After insertion: anchor static parts, check the size with `execute_luau` (`model:GetExtentsSize()`), use `model:ScaleTo()` if it is wrong, set colors/materials if they did not come through, then do the `vaiana-visual-check` loop.
4. Want a richer texture on the result? `generate_texture` (Roblox_Studio MCP) can re-texture a MeshPart from a text prompt.
