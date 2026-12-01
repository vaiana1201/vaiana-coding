--!strict
-- Vaiana Coding admin console (server side).
-- Press F2 in game to open it. Only admins can run commands:
-- in Studio everyone is admin; in a live game, the place owner (or group rank >= 254)
-- and the user ids listed in EXTRA_ADMINS.
--
-- Add your own commands in COMMANDS below. Other systems can react to commands
-- through the BindableEvents in ServerStorage.AdminEvents (e.g. ResetData).

local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local ServerStorage = game:GetService("ServerStorage")
local RunService = game:GetService("RunService")
local MessagingService = game:GetService("MessagingService")

local EXTRA_ADMINS: { number } = {}
local GLOBAL_TOPIC = "VaianaGlobalMessage"

local remote = Instance.new("RemoteEvent")
remote.Name = "AdminConsoleRemote"
remote.Parent = ReplicatedStorage

local events = Instance.new("Folder")
events.Name = "AdminEvents"
events.Parent = ServerStorage

-- Fired with (player) when an admin runs "resetdata". Your data module should
-- listen to it and reset that player's saved data.
local resetData = Instance.new("BindableEvent")
resetData.Name = "ResetData"
resetData.Parent = events

local function isAdmin(player: Player): boolean
	if RunService:IsStudio() then
		return true
	end
	if table.find(EXTRA_ADMINS, player.UserId) then
		return true
	end
	if game.CreatorType == Enum.CreatorType.User then
		return player.UserId == game.CreatorId
	end
	local ok, rank = pcall(function()
		return player:GetRankInGroup(game.CreatorId)
	end)
	return ok and rank >= 254
end

local function reply(player: Player, text: string)
	remote:FireClient(player, "output", text)
end

local function showBanner(text: string, seconds: number)
	remote:FireAllClients("banner", text, seconds)
end

local function findPlayer(name: string?): Player?
	if not name then
		return nil
	end
	local lower = string.lower(name)
	for _, p in Players:GetPlayers() do
		if string.sub(string.lower(p.Name), 1, #lower) == lower then
			return p
		end
	end
	return nil
end

type Command = { help: string, run: (Player, { string }) -> string }

local COMMANDS: { [string]: Command } = {}

COMMANDS.help = {
	help = "List the commands",
	run = function()
		local lines = {}
		for name, cmd in COMMANDS do
			table.insert(lines, `{name} — {cmd.help}`)
		end
		table.sort(lines)
		return table.concat(lines, "\n")
	end,
}

COMMANDS.resetdata = {
	help = "resetdata [player] — reset saved data (yours by default)",
	run = function(player, args)
		local target = findPlayer(args[1]) or player
		resetData:Fire(target)
		return `ResetData fired for {target.Name}. Rejoin to see a fresh start.`
	end,
}

COMMANDS.global = {
	help = "global <seconds> <message> — message on every server",
	run = function(_player, args)
		local seconds = tonumber(args[1]) or 10
		local text = table.concat(args, " ", 2)
		if text == "" then
			return "Usage: global <seconds> <message>"
		end
		local ok = pcall(function()
			MessagingService:PublishAsync(GLOBAL_TOPIC, { text = text, seconds = seconds })
		end)
		if not ok then
			showBanner(text, seconds) -- MessagingService unavailable (e.g. unpublished place): show here only
			return "Shown on this server only (MessagingService unavailable)."
		end
		return "Global message sent."
	end,
}

COMMANDS.tp = {
	help = "tp <player> — teleport to a player",
	run = function(player, args)
		local target = findPlayer(args[1])
		local from = player.Character
		local to = target and target.Character
		if not (from and to) then
			return "Player not found."
		end
		from:PivotTo(to:GetPivot() * CFrame.new(0, 0, 4))
		return `Teleported to {target and target.Name}.`
	end,
}

COMMANDS.speed = {
	help = "speed <number> — change your walk speed",
	run = function(player, args)
		local humanoid = player.Character and player.Character:FindFirstChildOfClass("Humanoid")
		if not humanoid then
			return "No character."
		end
		humanoid.WalkSpeed = math.clamp(tonumber(args[1]) or 16, 0, 500)
		return `WalkSpeed = {humanoid.WalkSpeed}`
	end,
}

local lastCommand: { [Player]: number } = {}

remote.OnServerEvent:Connect(function(player: Player, line: unknown)
	if typeof(line) ~= "string" or #line > 500 then
		return
	end
	if not isAdmin(player) then
		return
	end
	local now = os.clock()
	if lastCommand[player] and now - lastCommand[player] < 0.3 then
		return
	end
	lastCommand[player] = now

	local args = string.split(line, " ")
	local name = string.lower(table.remove(args, 1) or "")
	local command = COMMANDS[name]
	if not command then
		reply(player, `Unknown command "{name}". Type help.`)
		return
	end
	local ok, result = pcall(command.run, player, args)
	reply(player, if ok then tostring(result) else `Error: {result}`)
end)

Players.PlayerAdded:Connect(function(player)
	if isAdmin(player) then
		remote:FireClient(player, "admin", true)
	end
end)
for _, player in Players:GetPlayers() do
	if isAdmin(player) then
		remote:FireClient(player, "admin", true)
	end
end

Players.PlayerRemoving:Connect(function(player)
	lastCommand[player] = nil
end)

task.spawn(function()
	pcall(function()
		MessagingService:SubscribeAsync(GLOBAL_TOPIC, function(message)
			local data = message.Data
			if typeof(data) == "table" and typeof(data.text) == "string" then
				showBanner(data.text, tonumber(data.seconds) or 10)
			end
		end)
	end)
end)
