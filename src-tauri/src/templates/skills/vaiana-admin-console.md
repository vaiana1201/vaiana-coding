---
name: vaiana-admin-console
description: Use when the user wants admin/debug commands, to reset their data, give items or currency for testing, send a message to all servers, or when adding a new data system that should support data reset. Explains the F2 admin console that ships with every Vaiana project.
---

# F2 admin console

Every project has an admin console:
- `src/ServerScriptService/AdminConsole.server.luau` (commands, admin check, global messages)
- `src/StarterPlayer/StarterPlayerScripts/AdminConsole.client.luau` (F2 window, global message banner)

In Studio everyone is admin. In a live game: the place owner (or group rank ≥ 254) plus the ids in `EXTRA_ADMINS`.

## Built-in commands

`help`, `resetdata [player]`, `global <seconds> <message>` (all servers through MessagingService), `tp <player>`, `speed <n>`.

## Adding a command

Add an entry to `COMMANDS` in the server script:

```luau
COMMANDS.coins = {
	help = "coins <amount> [player] — give coins",
	run = function(player, args)
		local target = findPlayer(args[2]) or player
		local amount = tonumber(args[1]) or 0
		-- call your data/currency module here, e.g. CurrencyService.add(target, amount)
		return `Gave {amount} coins to {target.Name}`
	end,
}
```

Commands always run on the server and the admin check is done before every command. Never move that check to the client.

## Wiring resetdata

`resetdata` fires `ServerStorage.AdminEvents.ResetData` with the target player. When you write or change the data module, connect it:

```luau
local ServerStorage = game:GetService("ServerStorage")
ServerStorage:WaitForChild("AdminEvents"):WaitForChild("ResetData").Event:Connect(function(player: Player)
	-- replace the player's data with the default template, save, then kick so they rejoin fresh
end)
```

When you add a new system worth testing (currency, pets, quests…), add a matching admin command so the user can test it fast. Use the console in playtests too (`user_keyboard_input` F2 + `textInput`).
