---
name: vaiana-map-building
description: Use when building or changing a map, level, lobby, island, village, arena, terrain, buildings or the game's lighting/atmosphere. Rules for clean maps with no floating parts, good scale and beautiful lighting.
---

# Building maps that look good

## Plan before placing anything

1. Write a short plan: zones (spawn, main area, shops, paths), size of each zone in studs, the style (cartoon, realistic, low-poly…), 3-5 colors.
2. Player scale: character ≈ 5 studs tall, walk speed 16 studs/s. Paths 10-16 studs wide, doors 5×8, floors 12-16 studs high, a "small" house ≈ 30×30.
3. Work on a grid: positions and sizes in multiples of 1 or 2 studs. Snap everything. It removes gaps and Z-fighting.

## Build with modules, not with 500 loose parts

- Make one good model per building block (wall segment, window, roof piece, fence, tree, lamp) as `.model.json` (or a Model in Studio), set its `PrimaryPart`, then place copies.
- Group by zone: `Workspace/Map/Village/House_01`, never loose parts at the Workspace root.
- All static map parts: `Anchored = true`. Small decorations: `CanCollide = false`, `CanTouch = false`, `CanQuery = false`, `CastShadow = false` (see `vaiana-performance`).
- Roofs: build them from `WedgePart`s or `CornerWedgePart`s and check the slope points UP (rotate 180° if a screenshot shows it upside down).
- Avoid perfectly flat grey worlds: use 2-3 materials per surface type (Grass + LeafyGrass, Cobblestone + Slate…), small color variations (±5%) between copies, and props (rocks, bushes, crates, lamps) to break straight lines.

## Generation tools (Roblox_Studio MCP)

- `generate_scene` (prompt + bounding box) for a first pass of a whole area, then clean it up by hand.
- `generate_procedural_model` (use `async: true`) for props, buildings and vehicles made of primitive parts with editable attributes.
- `generate_mesh` for organic shapes parts can't make (creatures, statues, rocks). Give a realistic `size` and a `maxTriangles` (2 000-8 000 for props).
- `generate_material` to create a custom MaterialVariant (stylized grass, wood planks…), then set `Material` + `MaterialVariant` on parts.
- For hand-made 3D models use Blender (`vaiana-blender-models` skill).
- Inserted or generated content still has to pass the checks below.

## Terrain

Terrain is not synced by Rojo. Create it in edit mode with the Studio MCP (`execute_luau`), e.g.:

```luau
local terrain = workspace.Terrain
terrain:FillBlock(CFrame.new(0, -5, 0), Vector3.new(512, 10, 512), Enum.Material.Grass)
terrain:FillBall(Vector3.new(60, 0, 40), 25, Enum.Material.Rock)
terrain:FillBlock(CFrame.new(-80, -2, 0), Vector3.new(60, 4, 60), Enum.Material.Water)
```

Then ask the user to save the place (or use `save_place`) so terrain is not lost.

## Lighting recipe (biggest visual upgrade for the least work)

Apply in edit mode with `execute_luau`, then check with screenshots:

```luau
local Lighting = game:GetService("Lighting")
Lighting.Technology = Enum.Technology.Future -- if the user accepts the performance cost, otherwise ShadowMap
Lighting.Brightness = 3
Lighting.ClockTime = 14
Lighting.EnvironmentDiffuseScale = 1
Lighting.EnvironmentSpecularScale = 1
Lighting.OutdoorAmbient = Color3.fromRGB(140, 140, 150)

local atmosphere = Lighting:FindFirstChildOfClass("Atmosphere") or Instance.new("Atmosphere")
atmosphere.Density = 0.3
atmosphere.Haze = 1
atmosphere.Parent = Lighting

local cc = Lighting:FindFirstChild("ColorCorrection") or Instance.new("ColorCorrectionEffect")
cc.Name = "ColorCorrection"
cc.Saturation = 0.15
cc.Contrast = 0.1
cc.Parent = Lighting

local bloom = Lighting:FindFirstChildOfClass("BloomEffect") or Instance.new("BloomEffect")
bloom.Intensity = 0.4
bloom.Size = 24
bloom.Threshold = 1.5
bloom.Parent = Lighting
```

Add `PointLight`/`SpotLight` in lamps and shops, warm colors indoors, and a `SunRaysEffect` for outdoor maps. Tune to the style (cartoon = more saturation, horror = low brightness + fog).

## Mandatory checks (vaiana-visual-check)

- Screenshot every zone from 3 angles (top-down overview, 3/4 view, player eye height).
- Look for: floating parts, gaps, parts inside each other, upside-down roofs/wedges, holes in the floor, things blocking paths, spawn inside a wall.
- Walk the main path in a playtest with `character_navigation` to be sure the player can actually go everywhere.
- Fix, re-screenshot, repeat until clean.
