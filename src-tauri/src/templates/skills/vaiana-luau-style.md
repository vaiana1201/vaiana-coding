---
name: vaiana-luau-style
description: Use whenever writing or reviewing Luau code in this project - strict typing, module structure, client/server/shared split, naming, deprecated APIs to avoid and error handling. Read it before creating a new system.
---

# Luau style for this project

Typed, small modules catch bugs before the playtest. Treat type errors like compile errors.

## Every file

- First line `--!strict`.
- Services at the top: `local Players = game:GetService("Players")`.
- Types for function parameters and returns, and for tables used across modules:

```luau
--!strict
export type PetData = { id: string, rarity: "Common" | "Rare" | "Legendary", power: number }

local Pets = {}

function Pets.totalPower(pets: { PetData }): number
	local total = 0
	for _, pet in pets do
		total += pet.power
	end
	return total
end

return Pets
```

## Structure

```
src/ServerScriptService/   Main.server.luau (bootstraps services), Services/*.luau (one per system: DataService, ShopService…)
src/ServerStorage/         server-only modules and assets
src/ReplicatedStorage/     Shared/ (config, types, utils), Remotes (one folder), UI theme
src/StarterPlayer/StarterPlayerScripts/  Main.client.luau, Controllers/*.luau (UIController, InputController…)
```

- One system = one module with a clear API. Scripts (`.server.luau`, `.client.luau`) are thin entry points that require modules.
- Config and balance numbers in `ReplicatedStorage/Shared/Config`, never hard-coded in logic.
- Remotes created in one place (a `Remotes` module or folder), named by action (`BuyItem`, `EquipPet`).

## Modern APIs (the old ones still "work" but are wrong)

| Don't | Do |
|------|----|
| `wait()`, `spawn()`, `delay()` | `task.wait()`, `task.spawn()`, `task.delay()` |
| `Instance.new("Part", parent)` | create, set properties, set `Parent` last |
| `game.Workspace` / `game.Players` | `workspace`, `game:GetService("Players")` |
| `FindFirstChild` chains that assume load order on the client | `WaitForChild` (with timeout) |
| `BodyVelocity`, `BodyGyro`, `BodyPosition` | `LinearVelocity`, `AlignOrientation`, `AlignPosition` |
| `..` concatenation inside loops | collect in a table then `table.concat`, or interpolated strings like `` `{a} {b}` `` |
| `pairs(t)`/`ipairs(t)` everywhere | generalized iteration `for k, v in t do` |

## Errors and logging

- Wrap anything that calls Roblox web services (DataStore, MarketplaceService, HttpService, TeleportService, UserOwnsGamePassAsync…) in `pcall` and handle failure.
- Use `Debug.print()` from `ReplicatedStorage.Debug` (see CLAUDE.md) so logs appear in Studio only.
- Fail loudly in Studio (`assert`, `warn`) and gracefully in production.

## Before you finish

Re-read your diff, then check the Studio console during a playtest (`vaiana-visual-check`). No red errors, no yellow warnings from your code.
