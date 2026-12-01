---
name: vaiana-game-loops
description: Use when designing or balancing gameplay - core loop, progression, currencies, upgrades, rebirths, pets/eggs, simulators, tycoons, obbies, round-based games, onboarding/tutorial, daily rewards, retention, leaderboards. Proven Roblox patterns and number formulas.
---

# Game loops, progression and retention

## Core loop first

Write the loop in one line before coding: *action → reward → upgrade → bigger action*. Examples:
- Simulator: click/train → currency → buy upgrades/pets → train faster → rebirth for a permanent multiplier.
- Tycoon: droppers make money → buy buttons (more droppers, walls, floors) → bigger base → rebirth.
- Round-based: lobby → round (survive / win) → coins → shop (skins, abilities) → next round.
- Obby/escape: stages → checkpoints → wins/time → leaderboard and skins.

The first 30 seconds must already show the loop. The first 5 minutes must give 3-5 rewards.

## Numbers that feel good

- Upgrade cost: `cost(n) = base * growth^n`, growth 1.12-1.25. Reward per action grows slower (linear or growth ~1.08) so upgrades stay meaningful.
- Rebirth: costs ~10× the current progress, resets currency/upgrades, gives a permanent multiplier (+50% to +100% per rebirth). First rebirth reachable in 15-30 minutes.
- Pets/eggs: rarities Common 60%, Uncommon 25%, Rare 10%, Epic 4%, Legendary 0.9%, Mythic 0.1%; each tier ~2-3× the power of the previous. Show odds in the UI. Equip limit + inventory limit (sold as game passes).
- Big numbers: abbreviate (K, M, B, T, Qa…) and use a shared formatter module.
- Put every balance value in ONE config module (`src/ReplicatedStorage/Config/Balance.luau`) so tuning never touches logic.

## Data and server authority

- Currencies, inventory and progress live on the server, saved with a robust data module (see the `vaiana-datastore` skill: session locking, retries, autosave, BindToClose).
- `leaderstats` folder for the 1-2 numbers players brag about.
- The client only asks ("I clicked train"); the server checks cooldowns and distance, then awards.

## Onboarding (where most players leave)

- No walls of text. Arrow/beam pointing at the next thing to do, one step at a time.
- Step 1 must be done in under 10 seconds and give a reward with sound + particles.
- Track every step with funnel analytics (official skill `rbx-instrument-analytics`) to see where players quit, then fix that step.

## Retention features (add once the loop is fun)

- Daily rewards (streak, day 7 big reward), timed free gifts (5, 10, 15, 30 min), quests (daily/weekly), limited events, codes (Twitter/Discord codes), group-join reward, friend boost (+10% per friend in server), offline earnings (capped).
- Leaderboards with `OrderedDataStore` (update every few minutes, not every change).
- Social: show other players' pets/auras/tags, trading only with server validation.

## Before saying it's done

Playtest the first 5 minutes yourself with the `vaiana-visual-check` loop: is it clear what to do, is the first reward fast, are numbers readable? Report the pacing to the user (time to first upgrade, first rebirth).
