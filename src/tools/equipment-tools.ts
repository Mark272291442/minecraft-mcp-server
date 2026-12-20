import type mineflayer from 'mineflayer';
import { ToolFactory } from '../tool-factory.js';
import { chooseArmorUpgrades, ARMOR_SLOTS, type ArmorSlot } from '../autonomy/equipment-policy.js';

const EQUIPMENT_INDEX: Record<ArmorSlot, number> = { head: 5, torso: 6, legs: 7, feet: 8 };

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
      const nearbyHostile = Object.values(bot.entities).find(entity =>
        entity.type === 'mob' &&
        entity.position.distanceTo(bot.entity.position) <= 8 &&
        /^(zombie|husk|drowned|skeleton|stray|spider|cave_spider|creeper|witch|enderman|pillager|vindicator|ravager|phantom|blaze|ghast|wither_skeleton|piglin_brute|warden|breeze)$/.test(entity.name)
      );
      if (nearbyHostile) {
        return factory.createErrorResponse(`Armor management paused: nearby hostile ${nearbyHostile.name}; retreat before changing equipment.`);
      }

      const equipped: Partial<Record<ArmorSlot, string>> = {};
      for (const slot of ARMOR_SLOTS) {
        const current = bot.inventory.slots[EQUIPMENT_INDEX[slot]];
        if (current) equipped[slot] = current.name;
      }
      const upgrades = chooseArmorUpgrades(bot.inventory.items(), equipped);
      if (upgrades.length === 0) {
        return factory.createResponse('Armor check complete: no strictly better armor pieces are available in inventory.');
      }

      const changed: string[] = [];
      for (const upgrade of upgrades) {
        const item = bot.inventory.items().find(candidate => candidate.name === upgrade.name);
        if (!item) continue;
        const current = bot.inventory.slots[EQUIPMENT_INDEX[upgrade.slot]];
        if (current && !chooseArmorUpgrades([{ name: upgrade.name }], { [upgrade.slot]: current.name }).length) continue;
        await bot.equip(item, upgrade.slot);
        changed.push(`${upgrade.name} (${upgrade.slot})`);
      }
      return factory.createResponse(`Equipped ${changed.length} armor upgrade(s): ${changed.join(', ') || 'none'}.`);
    }
  );
}
