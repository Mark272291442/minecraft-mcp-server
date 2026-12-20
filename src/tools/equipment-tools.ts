import type mineflayer from 'mineflayer';
import { ToolFactory } from '../tool-factory.js';
import { getRemainingDurability, shouldReplaceWornTool } from '../autonomy/equipment-policy.js';
import { getHostileDanger } from '../autonomy/combat-policy.js';

interface DurableItem {
  name: string;
  durabilityUsed?: number;
  maxDurability?: number;
}

function durability(item: DurableItem | null | undefined) {
  if (!item || typeof item.durabilityUsed !== 'number' || typeof item.maxDurability !== 'number') return undefined;
  return getRemainingDurability(item.durabilityUsed, item.maxDurability);
}

function nearbyHostile(bot: mineflayer.Bot): string | undefined {
  return Object.values(bot.entities).find(entity =>
    entity.type === 'mob' && entity.position.distanceTo(bot.entity.position) <= 8 &&
    getHostileDanger(entity.name) > 0
  )?.name;
}

export function registerEquipmentTools(factory: ToolFactory, getBot: () => mineflayer.Bot): void {
  factory.registerTool(
    'equip-best-armor',
    'Equip only armor pieces that are strictly better than the currently worn piece; refuses to change gear near hostiles or in a dangerous survival state.',
    {},
    async () => {
      const bot = getBot();
      if (bot.health <= 8 || bot.food <= 5 || bot.oxygenLevel < 30) {
        return factory.createErrorResponse('Armor management refused: health, hunger or oxygen is too low.');
      }
      const hostile = nearbyHostile(bot);
      if (hostile) return factory.createErrorResponse(`Armor management paused: nearby hostile ${hostile}; retreat before changing equipment.`);

      const equipped: Partial<Record<import('../autonomy/equipment-policy.js').ArmorSlot, string>> = {};
      const slots = { head: 5, torso: 6, legs: 7, feet: 8 } as const;
      for (const [slot, index] of Object.entries(slots) as Array<[keyof typeof slots, number]>) {
        const current = bot.inventory.slots[index];
        if (current) equipped[slot] = current.name;
      }
      const upgrades = (await import('../autonomy/equipment-policy.js')).chooseArmorUpgrades(bot.inventory.items(), equipped);
      if (upgrades.length === 0) return factory.createResponse('Armor check complete: no strictly better armor pieces are available in inventory.');
      const changed: string[] = [];
      for (const upgrade of upgrades) {
        const item = bot.inventory.items().find(candidate => candidate.name === upgrade.name);
        if (!item) continue;
        await bot.equip(item, upgrade.slot);
        changed.push(`${upgrade.name} (${upgrade.slot})`);
      }
      return factory.createResponse(`Equipped ${changed.length} armor upgrade(s): ${changed.join(', ') || 'none'}.`);
    }
  );

  factory.registerTool(
    'check-held-tool-durability',
    'Inspect held tool durability and report whether it has reached the conservative replacement threshold.',
    {},
    async () => {
      const bot = getBot();
      const held = bot.heldItem as (typeof bot.heldItem & DurableItem);
      if (!held) return factory.createResponse('No item is currently held.');
      const remaining = durability(held);
      if (remaining === undefined) return factory.createResponse(`Durability data is unavailable for ${held.name}; no replacement recommendation can be made safely.`);
      return factory.createResponse(JSON.stringify({
        item: held.name,
        durabilityUsed: held.durabilityUsed,
        maxDurability: held.maxDurability,
        remainingPercent: Math.round(remaining * 100),
        replacementRecommended: remaining <= 20
      }, null, 2));
    }
  );

  factory.registerTool(
    'replace-worn-held-tool',
    'Replace a held pickaxe, axe, shovel or sword at or below 20% durability with a fresh same-family tool of equal or higher material tier. Never repairs or discards the old tool.',
    {},
    async () => {
      const bot = getBot();
      if (bot.health <= 8 || bot.food <= 5 || bot.oxygenLevel < 30) {
        return factory.createErrorResponse('Tool replacement refused: health, hunger or oxygen is too low.');
      }
      const hostile = nearbyHostile(bot);
      if (hostile) return factory.createErrorResponse(`Tool replacement paused: nearby hostile ${hostile}; retreat first.`);
      const held = bot.heldItem as (typeof bot.heldItem & DurableItem);
      if (!held) return factory.createResponse('No held tool to replace.');
      const currentRemaining = durability(held);
      if (currentRemaining === undefined) return factory.createErrorResponse('Held item durability data is unavailable; replacement skipped.');
      if (currentRemaining > 0.2) return factory.createResponse(`Replacement not needed: ${held.name} has ${Math.round(currentRemaining * 100)}% durability remaining.`);
      const candidates = bot.inventory.items().filter(item => item.name !== held.name || item.slot !== held.slot)
        .map(item => {
          const candidate = item as typeof item & DurableItem;
          return { item: candidate, remaining: durability(candidate) };
        })
        .filter(candidate => shouldReplaceWornTool({
          currentName: held.name,
          currentRemaining,
          candidateName: candidate.item.name,
          candidateRemaining: candidate.remaining
        }))
        .sort((a, b) => (b.remaining ?? 0) - (a.remaining ?? 0));
      const replacement = candidates[0]?.item;
      if (!replacement) return factory.createResponse(`No safe replacement found for ${held.name}; it remains equipped. The old tool was not discarded.`);
      await bot.equip(replacement, 'hand');
      return factory.createResponse(`Replaced ${held.name} (${Math.round(currentRemaining * 100)}% remaining) with ${replacement.name} (${Math.round((durability(replacement) ?? 0) * 100)}% remaining). Old tool retained in inventory.`);
    }
  );
}
