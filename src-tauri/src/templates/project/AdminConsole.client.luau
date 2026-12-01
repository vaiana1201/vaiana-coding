--!strict
-- Vaiana Coding admin console (client side). F2 opens/closes it (admins only).
-- Also shows global message banners for every player.

local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local UserInputService = game:GetService("UserInputService")
local TweenService = game:GetService("TweenService")

local player = Players.LocalPlayer
local remote = ReplicatedStorage:WaitForChild("AdminConsoleRemote") :: RemoteEvent

local isAdmin = false

local gui = Instance.new("ScreenGui")
gui.Name = "AdminConsole"
gui.ResetOnSpawn = false
gui.DisplayOrder = 1000
gui.ZIndexBehavior = Enum.ZIndexBehavior.Sibling

local panel = Instance.new("Frame")
panel.Name = "Panel"
panel.AnchorPoint = Vector2.new(0.5, 0)
panel.Position = UDim2.fromScale(0.5, 0.05)
panel.Size = UDim2.fromScale(0.5, 0.45)
panel.BackgroundColor3 = Color3.fromRGB(20, 20, 26)
panel.BackgroundTransparency = 0.1
panel.Visible = false
panel.Parent = gui
Instance.new("UICorner").Parent = panel

local output = Instance.new("TextLabel")
output.Name = "Output"
output.BackgroundTransparency = 1
output.Position = UDim2.fromScale(0.03, 0.04)
output.Size = UDim2.fromScale(0.94, 0.74)
output.Font = Enum.Font.Code
output.TextSize = 16
output.TextColor3 = Color3.fromRGB(220, 220, 230)
output.TextXAlignment = Enum.TextXAlignment.Left
output.TextYAlignment = Enum.TextYAlignment.Bottom
output.TextWrapped = true
output.Text = "Admin console — type help"
output.Parent = panel

local input = Instance.new("TextBox")
input.Name = "Input"
input.Position = UDim2.fromScale(0.03, 0.82)
input.Size = UDim2.fromScale(0.94, 0.13)
input.BackgroundColor3 = Color3.fromRGB(40, 40, 50)
input.TextColor3 = Color3.new(1, 1, 1)
input.PlaceholderText = "command…"
input.Font = Enum.Font.Code
input.TextSize = 18
input.ClearTextOnFocus = false
input.Text = ""
input.Parent = panel
Instance.new("UICorner").Parent = input

local banner = Instance.new("TextLabel")
banner.Name = "GlobalBanner"
banner.AnchorPoint = Vector2.new(0.5, 0)
banner.Position = UDim2.fromScale(0.5, -0.2)
banner.Size = UDim2.fromScale(0.6, 0.08)
banner.BackgroundColor3 = Color3.fromRGB(255, 200, 60)
banner.TextColor3 = Color3.fromRGB(30, 20, 0)
banner.Font = Enum.Font.FredokaOne
banner.TextScaled = true
banner.Text = ""
banner.Parent = gui
Instance.new("UICorner").Parent = banner

gui.Parent = player:WaitForChild("PlayerGui")

local lines: { string } = { output.Text }
local function print_(text: string)
	table.insert(lines, text)
	while #lines > 30 do
		table.remove(lines, 1)
	end
	output.Text = table.concat(lines, "\n")
end

input.FocusLost:Connect(function(enterPressed)
	if not enterPressed or input.Text == "" then
		return
	end
	print_("> " .. input.Text)
	remote:FireServer(input.Text)
	input.Text = ""
	input:CaptureFocus()
end)

UserInputService.InputBegan:Connect(function(io, processed)
	if io.KeyCode == Enum.KeyCode.F2 and isAdmin and not (processed and not panel.Visible) then
		panel.Visible = not panel.Visible
		if panel.Visible then
			input:CaptureFocus()
		end
	end
end)

local bannerToken = 0
remote.OnClientEvent:Connect(function(kind: string, a: any, b: any)
	if kind == "admin" then
		isAdmin = a == true
	elseif kind == "output" then
		print_(tostring(a))
	elseif kind == "banner" then
		bannerToken += 1
		local token = bannerToken
		banner.Text = tostring(a)
		local info = TweenInfo.new(0.35, Enum.EasingStyle.Back, Enum.EasingDirection.Out)
		TweenService:Create(banner, info, { Position = UDim2.fromScale(0.5, 0.03) }):Play()
		task.delay(tonumber(b) or 10, function()
			if token == bannerToken then
				TweenService:Create(banner, TweenInfo.new(0.25), { Position = UDim2.fromScale(0.5, -0.2) }):Play()
			end
		end)
	end
end)
