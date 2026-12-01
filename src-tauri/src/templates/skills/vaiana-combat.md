---
name: vaiana-combat
description: Use for combat and damage - melee hitboxes, weapons, guns/raycasts, projectiles, abilities with cooldowns, health, enemies/NPC AI, PvP and anti-cheat. Server-authoritative patterns that feel responsive.
---

# Combat (server-authoritative but responsive)

Golden rule: **the client shows, the server decides.** The client plays the animation, VFX and sound instantly (feels responsive); the server validates and applies damage.

## Flow of one attack

1. Client: input → play swing animation + sound immediately → `AttackRemote:FireServer(targetHint?)`.
2. Server: check cooldown (stored on the server per player), check the player is alive, check distance/angle, compute the hitbox itself, apply damage, then tell nearby clients to play hit VFX.
3. Never accept damage amounts, positions of hits or "I hit X" as truth from the client. A hint is only a hint: re-check it.

## Melee hitbox (server)

```luau
--!strict
local params = OverlapParams.new()
params.FilterType = Enum.RaycastFilterType.Exclude

local function meleeHit(attacker: Model, range: number, width: number): { Humanoid }
	local root = attacker:FindFirstChild("HumanoidRootPart") :: BasePart?
	if not root then return {} end
	params.FilterDescendantsInstances = { attacker }
	local cf = root.CFrame * CFrame.new(0, 0, -range / 2)
	local parts = workspace:GetPartBoundsInBox(cf, Vector3.new(width, 5, range), params)
	local hit: { [Humanoid]: boolean } = {}
	local list: { Humanoid } = {}
	for _, part in parts do
		local model = part:FindFirstAncestorOfClass("Model")
		local hum = model and model:FindFirstChildOfClass("Humanoid")
		if hum and hum.Health > 0 and not hit[hum] then
			hit[hum] = true
			table.insert(list, hum)
		end
	end
	return list
end
```

## Guns / ranged

- Hitscan: the server does `workspace:Raycast(origin, direction * maxRange, raycastParams)` from the character's head/tool, with the client's aim direction only as input (clamp spread, check the origin is near the character).
- Projectiles: simulate on the server with steps of raycasts (or a FastCast-style module) and render a cosmetic copy on clients.
- Rate of fire and ammo checked on the server.

## Abilities and cooldowns

- One `AbilityConfig` module: damage, cooldown, range, cost. Cooldown timestamps stored on the server (`os.clock()`), mirrored to the client only for the UI.
- Show cooldowns in the UI (radial fill or darkening + countdown).

## NPC enemies

- Server-owned, `SetNetworkOwner(nil)` on their root part for predictable physics.
- Simple state machine: Idle → Chase (PathfindingService or MoveTo when close) → Attack → Dead. Update at 5-10 Hz, not every frame.
- Many enemies: pool and reuse models, disable unused animations, stream out far ones.

## Feel

Hit stop (tiny 0.05 s pause), knockback (`AssemblyLinearVelocity` impulse on the server), damage numbers popping up, red flash `Highlight`, hit sound with random pitch, camera shake for the attacker. See `vaiana-animation-vfx-sound`.

## Anti-cheat basics

Rate-limit every remote (`vaiana-remote-events`), sanity-check speed/teleports on the server, never trust client health/damage/position values, and log suspicious events instead of instantly banning.

## Test

Playtest with the `vaiana-visual-check` loop: attack a dummy (`Model` with a Humanoid in Workspace), use `video_capture` to check the timing of animation + VFX + damage, read the console.
