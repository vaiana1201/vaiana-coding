---
name: vaiana-visual-check
description: Use after ANY change the player can see or feel (UI, map, models, lighting, VFX, animations, movement, combat, game flow) and whenever a bug is reported. Explains how to playtest, take screenshots and videos, simulate the player with the Roblox_Studio MCP, and how to share playtests with other agents.
---

# Visual check loop

You are not done when the code compiles. You are done when you have **seen** the result in Studio and it looks right.

## The loop

1. Write the change (files in `src/`, Rojo syncs them).
2. `list_roblox_studios` → pick the Studio whose name matches this project. Reuse the same `studio_id` for every call.
3. **Edit-mode check (no playtest needed)** for static things (map, models, lighting, UI layout):
   - `screen_capture` with `camera_position` + `look_at_position` to frame what you built. Take 2-3 angles (front, 3/4 from above, player eye height ≈ 5 studs above the ground).
4. **Play-mode check** for anything that runs (scripts, UI flows, movement, combat, VFX):
   - Take the playtest lock (see below), then `start_stop_play` with `is_start: true`.
   - `get_studio_state` until the `Client` datamodel is available.
   - Drive the player: `character_navigation` (walk to a position or instance), `user_keyboard_input` (keys, `textInput` for text boxes), `user_mouse_input` (`instance_path` like `LocalPlayer.PlayerGui.Shop.BuyButton` to click UI).
   - `screen_capture` at key moments. Use `video_capture` (start → actions → stop) ONLY for motion: animation smoothness, tweens, VFX timing, camera shake.
   - `get_console_output` and read every error and warning.
   - `start_stop_play` with `is_start: false`, then release the lock.
5. Look at the images like a player would. Fix what is ugly or broken, then loop again. Maximum 4 loops on one problem before you stop and explain to the user what blocks you.

## What to look for in the screenshots

- Floating or sunken parts, gaps between walls, roofs upside down, objects inside each other.
- Scale: a character is about 5 studs tall, a door 7-8 studs, a ceiling 12+ studs.
- UI: text cut off, overlapping frames, buttons off-screen, unreadable contrast, too small on a phone.
- Lighting: everything too dark or flat grey (see the `vaiana-map-building` skill).
- Errors in the console, even if the screen looks fine.

## Sharing playtests with other agents (MANDATORY)

Several agents work in this project at the same time and Studio can only run one playtest.

- Before `start_stop_play` with `is_start: true`, run exactly: `mkdir .vaiana/playtest-lock`
  - Success → the playtest is yours.
  - "File exists" → another agent is testing. Do NOT start, stop or touch the playtest. Do something else useful (edit-mode screenshots, code review, other parts of your task), then try the `mkdir` again later.
- When you are finished (and also if something fails), stop the playtest and run exactly: `rmdir .vaiana/playtest-lock`
- Keep playtests short (under 2 minutes). Never leave Studio in Play mode.
- Edit-mode `screen_capture` does not need the lock.

## Testing on phone and tablet

Most Roblox players are on mobile. For UI work, load the official `rbx-device-simulator-lua` skill (`get_roblox_skill`) and check at least one phone size.

## Official Roblox skills

At the start of any non-trivial task call `list_roblox_skills` and load the ones that fit with `get_roblox_skill` (analytics, Open Cloud, import from Blender, profiling, device simulator, unit tests…). They are kept up to date by Roblox.
