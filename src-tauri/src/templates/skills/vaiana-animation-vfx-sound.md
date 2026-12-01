---
name: vaiana-animation-vfx-sound
description: Use for game feel - tweens, character animations, cutscenes, camera effects, particles/VFX, trails, highlights, hit effects, music and sound effects, reward reveals. Patterns that look and sound polished, plus how to verify motion with video capture.
---

# Animation, VFX and sound ("juice")

Every player action should give feedback: movement + particles + sound. This is what separates a "made by AI" game from a game that feels good.

## Tweens (objects and UI)

```luau
--!strict
local TweenService = game:GetService("TweenService")

local function bob(part: BasePart)
	local info = TweenInfo.new(1.2, Enum.EasingStyle.Sine, Enum.EasingDirection.InOut, -1, true)
	TweenService:Create(part, info, { CFrame = part.CFrame * CFrame.new(0, 0.6, 0) }):Play()
end
```

- Easing: `Back`/`Out` for pops, `Quad`/`Out` for UI moves, `Sine`/`InOut` for idle loops, `Bounce` rarely.
- Tween a `Model` by tweening a `CFrameValue` and calling `model:PivotTo()` in its `Changed` event, or tween only the PrimaryPart of a welded, unanchored model.
- Cosmetic tweens run on the client (smooth, no server cost). Only the result (gameplay state) lives on the server.

## Character animations

- Play through the `Animator`: `humanoid:FindFirstChildOfClass("Animator"):LoadAnimation(animation)`. Load once, reuse the track.
- Set `track.Priority` (`Action` for attacks/emotes) and use `track:GetMarkerReachedSignal("Hit")` to sync damage/VFX/sound with the swing.
- `generate_animation` (Roblox_Studio MCP) can create an animation from a prompt; KeyframeSequence + `KeyframeSequenceProvider` works for quick tests (see CLAUDE.md).

## Particles and VFX

- `ParticleEmitter` with `Enabled = false` and `emitter:Emit(20)` for bursts (hits, coins, level up). Always set `Lifetime`, `Speed`, `SpreadAngle`, `Size` (NumberSequence that shrinks to 0), `Transparency` (fades to 1), `LightEmission` 0.5-1 for magic/energy.
- `Trail` on weapons and fast objects, `Beam` for lasers/links, `Highlight` for selection/outline, `PointLight` flash on explosions.
- Keep VFX in `ReplicatedStorage/VFX`, clone on the client, destroy with `Debris:AddItem(fx, lifetime)`.
- Camera shake on big hits: offset `Humanoid.CameraOffset` with a short decaying random tween (client only).

## Sound

- Organize: `SoundService` > `SoundGroup`s `Music`, `SFX`, `UI` (each with its own `Volume`) so a settings menu can control them.
- 3D sounds (footsteps, hits, machines) inside the part that makes them, with `RollOffMaxDistance` set. UI sounds with `SoundService:PlayLocalSound()`.
- Vary repeated sounds: random `PlaybackSpeed` 0.9-1.1 so they don't sound robotic.
- Every button click, purchase, reward, level up, hit and error has a sound. Music loops (`Looped = true`), lower volume (0.3-0.5) than SFX.
- Find audio with `search_asset` (`assetType: "Audio"`).

## Reward reveals and cutscenes

- Reward reveal: darken background → item scales in with `Back` easing + spinning rays image behind it + particles + sound → name and rarity text appear 0.2 s later. Rarity = color (grey, green, blue, purple, gold).
- Cutscenes: `Camera.CameraType = Scriptable`, tween `Camera.CFrame` between points, play sounds/VFX at key times, give control back with `CameraType = Custom`. Always skippable.

## Verify

Motion can't be judged from one screenshot: in a playtest, use `video_capture` (start → trigger the effect → stop) and check timing and smoothness, plus `get_console_output` for errors. See `vaiana-visual-check`.
