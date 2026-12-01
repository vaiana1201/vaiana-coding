---
name: vaiana-performance
description: Use when the game lags, has low FPS, high memory, slow loading or server lag, when building large maps or many objects/NPCs, and before publishing. Roblox optimization rules for parts, physics, scripts, remotes and streaming.
---

# Performance

Many players have cheap phones. Optimize before they leave.

## Measure first

Load the official skills `rbx-perf-profiling` (MicroProfiler) and `rbx-scene-analysis` (instance counts, memory, leaks) with `get_roblox_skill` and use them to find the real bottleneck before changing things.

## Parts and rendering

- Static parts `Anchored = true`. Decorations: `CanCollide = false`, `CanTouch = false`, `CanQuery = false`.
- `CastShadow = false` on small props and anything not touching the ground.
- MeshParts: `CollisionFidelity = Box` (or Hull) unless precise collision is needed; `RenderFidelity = Automatic`.
- Reuse the same mesh/texture ids (instancing) instead of many unique ones.
- Large worlds: `Workspace.StreamingEnabled = true`; important models `ModelStreamingMode = Persistent` only when the client really needs them always; others `Atomic` or `Default`. Client code must use `WaitForChild` or `ChildAdded` because streamed parts may not exist yet.
- Fewer, bigger parts beat many tiny parts. Unions are not free; prefer meshes for complex shapes.
- Lights: limit shadow-casting `PointLight`/`SpotLight`s (`Shadows = false` on most).

## Scripts

- No `while true do` loops doing work every frame on the server. Use events, or loops at a low rate (`task.wait(0.2)`+).
- `RunService.Heartbeat`/`RenderStepped` only for real per-frame work, keep it tiny. One central loop over many objects beats one loop per object.
- Disconnect connections you no longer need, `Destroy()` instances you remove (connections on destroyed instances are freed). Watch for tables keyed by Player that are never cleaned on `PlayerRemoving`.
- Pool frequently created objects (bullets, coins, VFX) instead of `Instance.new` + `Destroy` hundreds of times.
- `Debris:AddItem()` for short-lived effects.
- Cosmetic animations and VFX run on the client, not the server.

## Network

- Don't fire remotes every frame. Batch updates (e.g. 10 Hz), send only what changed.
- Rate-limit remotes on the server (`vaiana-remote-events`).
- Replicate less: things only the server needs live in `ServerStorage`/`ServerScriptService`.

## Physics

- Unanchored parts that move: set network ownership deliberately (`SetNetworkOwner(player)` for player vehicles, `nil` for NPCs).
- Sleep: avoid tiny constant forces that keep thousands of parts awake.

## Before publishing

Run the profiling skills, check memory on a phone with the device simulator, and report numbers (FPS, instance count, memory) to the user.
