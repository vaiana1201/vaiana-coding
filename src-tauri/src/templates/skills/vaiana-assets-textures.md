---
name: vaiana-assets-textures
description: Use when the game needs models, meshes, textures, materials, images, icons, decals, music or sound effects. Explains which source to use (Creator Store, Roblox generation tools, Blender, the user), how to make textures look good and how to check inserted assets for malicious scripts.
---

# Assets, textures, images and audio

## Pick the right source (in this order)

| Need | Best source |
|------|-------------|
| Common prop (tree, rock, crate, lamp, furniture) | `search_asset` (Creator Store, `priceFilter: "free"`, prefer `verifiedCreatorsOnly: true`) then `insert_asset` |
| Custom stylized model, moving parts | Blender (`vaiana-blender-models`) |
| Organic shape, creature, statue | `generate_mesh` (Roblox_Studio MCP), realistic `size`, `maxTriangles` 2 000-8 000 |
| Model built from parts with tweakable attributes | `generate_procedural_model` (`async: true`) |
| Better look on an existing mesh | `generate_texture` on the MeshPart/Model (`model: "Quality"` for hero objects) |
| Custom surface (stylized grass, planks, tiles) | `generate_material` → set `Material` + `MaterialVariant` |
| Music and sound effects | `search_asset` with `assetType: "Audio"` (use `audioMinDuration`/`audioMaxDuration`) |
| UI icons and images | `search_asset` with `assetType: "Image"`; if nothing fits, ask the user for images (they can generate them with an image AI) and upload them |

Run long generations with `async: true` and do other work while they run; collect with `wait_job_finished`.

## Making textures look good

- Consistency beats detail: one art style for the whole game. Cartoon game = flat colors, `SmoothPlastic`/`Plastic`, soft gradients. Realistic game = real materials + MaterialVariants + `SurfaceAppearance`.
- Use Roblox materials on parts instead of flat grey: `Wood`, `WoodPlanks`, `Brick`, `Cobblestone`, `Slate`, `Grass`, `Concrete`, `Metal`, `Fabric`… Combine 2-3 per surface type.
- Color variation: copies of the same prop get slightly different colors (±5% brightness) so the world does not look copy-pasted.
- Big flat surfaces: break them with a material change, trim parts or decals.
- Decals/Textures (`Texture` instance with `StudsPerTileU/V`) for tiling patterns on big walls/floors.
- Lighting changes how every texture looks: set it up early (`vaiana-map-building`).

## Uploading files

- Local images (PNG/JPG) that the user gives you: `upload_image` needs an http URL; for local files use `open_cloud_invoke` POST `/assets/v1/assets` with `assetType: "Decal"` or `"Image"`, the file in `fileContent`, scopes `asset:read`/`asset:write`, then poll the operation (official skill `rbx-open-cloud-usage`).
- Uploaded images go through moderation: they can take a moment before they show. Keep the asset ids in a module (`src/ReplicatedStorage/Assets.luau`), never scattered in scripts.

## SAFETY: check every inserted model

Free models can contain backdoors. After `insert_asset`, search inside it (`search_game_tree`, `script_grep`) for any Script/LocalScript/ModuleScript and look for: `require(` with a number, `getfenv`, `setfenv`, `loadstring`, `HttpService`, `MarketplaceService`, `TeleportService`, obfuscated strings, very long lines. Remove every script the user did not ask for and tell them what you removed. Never insert a model whose creator is different from the place owner without asking the user (see `search_asset` description).

## After inserting

Anchor static things, scale to the game (`Model:ScaleTo()`), group under the right folder, then do the `vaiana-visual-check` loop.
