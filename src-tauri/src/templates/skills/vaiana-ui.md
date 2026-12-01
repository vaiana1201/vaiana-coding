---
name: vaiana-ui
description: Use when creating or changing any interface (HUD, shop, inventory, menus, popups, buttons, notifications, loading screen). Rules for UI that looks professional, works on phone/tablet/PC and feels alive (tweens, sounds).
---

# Professional Roblox UI

Most players are on phones. A UI that only looks good on a PC monitor is broken.

## Structure

- One `ScreenGui` per screen/feature (`HUD`, `Shop`, `Inventory`), `ResetOnSpawn = false`, `ZIndexBehavior = Sibling`.
- Layout as `.model.json` in `src/StarterGui/`, behaviour in a `.client.luau` next to it (or in `StarterPlayerScripts`).
- Keep the safe area: `ScreenInsets = "CoreUISafeInsets"` (default) so nothing hides under the Roblox top bar or a phone notch.
- Name every element (`ShopFrame`, `BuyButton`, `PriceLabel`), never `Frame`/`TextButton`.

## Sizing that works on every screen

- Size and position with **Scale**, not Offset: `{"UDim2": [[0.3, 0], [0.4, 0]]}`.
- Put a `UIAspectRatioConstraint` in every panel and square button so it keeps its shape.
- Center things with `AnchorPoint = [0.5, 0.5]` + `Position = {"UDim2": [[0.5,0],[0.5,0]]}`.
- Text: `TextScaled = true` + a `UITextSizeConstraint` (`MaxTextSize` ~ 40, `MinTextSize` ~ 12), or a fixed `TextSize` inside a `UIScale`d container. Never tiny text.
- Buttons: big enough for a thumb (at least ~ 8% of the screen height on mobile).
- Lists and grids: `UIListLayout` / `UIGridLayout` + `UIPadding` inside a `ScrollingFrame` with `AutomaticCanvasSize = "Y"` and `CanvasSize = {"UDim2": [[0,0],[0,0]]}`.

## Style (what makes it look "pro")

- Pick ONE palette (2 main colors + 1 accent + white/black) and ONE font family, use them everywhere. Write them in `src/ReplicatedStorage/UITheme.luau` and reuse.
- Rounded corners: `UICorner` (`CornerRadius = {"UDim": [0.15, 0]}`).
- Outlines: `UIStroke` (`Thickness` 2-4, darker version of the fill color). For text outlines use `UIStroke` on the TextLabel or `TextStrokeTransparency = 0`.
- Depth: `UIGradient` (light top → darker bottom) on buttons and panels, and a darker "shadow" frame offset a few pixels below big buttons.
- Fonts that read well: `FredokaOne` or `LuckiestGuy` (cartoon / simulator), `GothamSSm` / `BuilderSans` (clean). Example: `"FontFace": {"Font": {"family": "rbxasset://fonts/families/FredokaOne.json", "weight": "Regular", "style": "Normal"}}`.
- Icons beat text: currency icon next to numbers, icon on every main button. Find icons with `search_asset` (`assetType: "Image"`) or ask the user to provide them; never leave a white square.
- Numbers: abbreviate (1.2K, 3.4M, 5.6B) and animate counting up when they change.

## Make it feel alive

```luau
--!strict
local TweenService = game:GetService("TweenService")
local SoundService = game:GetService("SoundService")

local POP = TweenInfo.new(0.12, Enum.EasingStyle.Back, Enum.EasingDirection.Out)

local function setupButton(button: GuiButton, clickSound: Sound?)
	local scale = button:FindFirstChildOfClass("UIScale") or Instance.new("UIScale")
	scale.Parent = button
	button.MouseEnter:Connect(function()
		TweenService:Create(scale, POP, { Scale = 1.08 }):Play()
	end)
	button.MouseLeave:Connect(function()
		TweenService:Create(scale, POP, { Scale = 1 }):Play()
	end)
	button.Activated:Connect(function() -- Activated works for mouse, touch and gamepad
		scale.Scale = 0.92
		TweenService:Create(scale, POP, { Scale = 1 }):Play()
		if clickSound then
			SoundService:PlayLocalSound(clickSound)
		end
	end)
end
```

- Open panels with a pop (UIScale 0.8 → 1, `Back` easing, 0.2 s) and fade the background; close faster (0.12 s).
- Feedback on every action: sound + small animation + notification text ("+50 coins" flying up).
- Use `Activated`, not `MouseButton1Click`, so it works on mobile and console.

## Security

UI only **asks**. Purchases, rewards and stats are decided by the server (RemoteEvent/RemoteFunction validated server-side). Never let the client tell the server a price or an amount.

## Check

Follow the `vaiana-visual-check` skill: open the UI in a playtest, click through it with `user_mouse_input`, screenshot each screen, and check a phone size with the `rbx-device-simulator-lua` official skill.
