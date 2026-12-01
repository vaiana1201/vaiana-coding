---
name: vaiana-monetization
description: Use when adding or changing game passes, developer products, Robux purchases, VIP, 2x boosts, shops sold for Robux, premium benefits or prices. Secure server-side patterns (ProcessReceipt) and how to create the products themselves via Open Cloud.
---

# Monetization (Robux)

## Two kinds of products

- **Game Pass**: bought once, owned forever (VIP, 2x coins, extra slots, special tool).
- **Developer Product**: can be bought many times (currency packs, boosts, revives, skips).

Create/edit them with the official skill `rbx-open-cloud-usage` (`open_cloud_invoke`) or ask the user to create them in the Creator Dashboard. Keep every id in ONE module:

```luau
-- src/ReplicatedStorage/Products.luau
return {
	Passes = { VIP = 0, DoubleCoins = 0 },        -- replace 0 with real ids
	Products = { Coins1000 = 0, Revive = 0 },
}
```

## Game passes (server)

```luau
--!strict
local MarketplaceService = game:GetService("MarketplaceService")
local Players = game:GetService("Players")

local owned: { [Player]: { [number]: boolean } } = {}

local function ownsPass(player: Player, passId: number): boolean
	local cache = owned[player]
	if not cache then cache = {}; owned[player] = cache end
	if cache[passId] == nil then
		local ok, result = pcall(MarketplaceService.UserOwnsGamePassAsync, MarketplaceService, player.UserId, passId)
		cache[passId] = ok and result == true
	end
	return cache[passId] :: boolean
end

MarketplaceService.PromptGamePassPurchaseFinished:Connect(function(player, passId, purchased)
	if purchased then
		local cache = owned[player] or {}
		cache[passId] = true
		owned[player] = cache
		-- apply the benefit right now
	end
end)

Players.PlayerRemoving:Connect(function(player) owned[player] = nil end)
```

## Developer products: ProcessReceipt (critical)

Rules that MUST hold:
1. There is exactly ONE `MarketplaceService.ProcessReceipt` callback in the whole game (one server script).
2. It must be **idempotent**: the same `PurchaseId` can arrive several times. Store handled purchase ids in the player's saved data (or a DataStore) and skip ones already granted.
3. Return `Enum.ProductPurchaseDecision.PurchaseGranted` only AFTER the reward is applied AND saved. If anything fails (player left, data not loaded, DataStore error) return `NotProcessedYet`, Roblox will retry later.
4. Never trust the client for what was bought or the amount: map `receiptInfo.ProductId` to a reward on the server.

```luau
local handlers: { [number]: (Player) -> () } = {
	-- [Products.Products.Coins1000] = function(player) addCoins(player, 1000) end,
}

MarketplaceService.ProcessReceipt = function(receiptInfo)
	local player = Players:GetPlayerByUserId(receiptInfo.PlayerId)
	if not player then return Enum.ProductPurchaseDecision.NotProcessedYet end
	local data = getLoadedData(player) -- your data module; nil if not loaded yet
	if not data then return Enum.ProductPurchaseDecision.NotProcessedYet end
	data.Purchases = data.Purchases or {}
	if data.Purchases[receiptInfo.PurchaseId] then
		return Enum.ProductPurchaseDecision.PurchaseGranted
	end
	local handler = handlers[receiptInfo.ProductId]
	if not handler then return Enum.ProductPurchaseDecision.NotProcessedYet end
	local ok = pcall(handler, player)
	if not ok then return Enum.ProductPurchaseDecision.NotProcessedYet end
	data.Purchases[receiptInfo.PurchaseId] = true
	if not saveNow(player) then return Enum.ProductPurchaseDecision.NotProcessedYet end
	return Enum.ProductPurchaseDecision.PurchaseGranted
end
```

## Prompting (client)

`MarketplaceService:PromptGamePassPurchase(player, id)` / `PromptProductPurchase(player, id)` from a LocalScript when the player clicks. Show the price with the Robux icon; get it with `MarketplaceService:GetProductInfo(id, Enum.InfoType.Product or GamePass)` (cache it).

## Design rules that make money without killing the game

- Sell time and convenience (2x coins, auto-collect, extra slots, skips), not power that ruins other players' fun.
- Always have cheap entry offers (25-100 Robux) and a few bigger ones. Show a "best value" tag.
- Starter pack shown after the first few minutes, not on join.
- Every pass is visible in-game (VIP tag, golden trail) so others want it.
- Test purchases in Studio: they are free test purchases there, check the reward is applied AND saved, rejoin and check again.
- Track purchases with analytics (official skill `rbx-instrument-analytics`).
