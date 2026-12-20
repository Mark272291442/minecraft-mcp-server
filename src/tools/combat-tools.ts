import { z } from 'zod';
import type { Bot } from 'mineflayer';
import { ToolFactory } from '../tool-factory.js';
import { observeWorld } from '../autonomy/world-observer.js';
import { getCombatBlockReason, getHostileDanger, MAX_COMBAT_SWINGS } from '../autonomy/combat-policy.js';

const WEAPON_NAMES = [
  'netherite_sword', 'diamond_sword', 'iron_sword', 'stone_sword', 'golden_sword', 'wooden_sword',
  'netherite_axe', 'diamond_axe', 'iron_axe', 'stone_axe', 'golden_axe', 'wooden_axe'
];
const SWING_DELAY_MS = 700;

function chooseWeapon(bot: Bot) {
  const items = bot.inventory.items();
  for (const name of WEAPON_NAMES) {
    const item = items.find(candidate => candidate.name === name);
    if (item) return item;
  }
  return undefined;
}

type NearbyEntity = NonNullable<ReturnType<Bot['nearestEntity']>>;

function isSupportedHostile(entity: NearbyEntity): boolean {
  return entity.type === 'mob' && Boolean(entity.name) && getHostileDanger(entity.name!) > 0;
}

export function registerCombatTools(factory: ToolFactory, getBot: () => Bot): void {
  factory.registerTool(
    'scan-combat-threats',
    'Inspect nearby supported hostile mobs, rank them by a conservative danger score, and report distance and position. This tool does not attack or move.',
    { radius: z.number().int().min(4).max(32).optional().default(16) },
    async ({ radius }) => {
      const bot = getBot();
      const origin = bot.entity.position;
      const threats = Object.values(bot.entities)
        .filter(entity => entity.isValid && entity.position && isSupportedHostile(entity))
        .map(entity => ({
          name: entity.name!,
          danger: getHostileDanger(entity.name!),
          distance: Number(origin.distanceTo(entity.position).toFixed(1)),
          position: { x: Math.floor(entity.position.x), y: Math.floor(entity.position.y), z: Math.floor(entity.position.z) }
        }))
        .filter(entity => entity.distance <= radius)
        .sort((a, b) => b.danger - a.danger || a.distance - b.distance);
      return factory.createResponse(JSON.stringify({
        health: bot.health,
        food: bot.food,
        threats,
        note: 'Danger scores are heuristic priorities, not a guarantee of combat outcome.'
      }, null, 2));
    }
  );

  factory.registerTool(
    'attack-nearby-hostile',
    'Perform a small bounded melee engagement against a supported nearby hostile only. Never chases, refuses creepers/wardens/ravagers/ghasts, requires a sword or axe, and stops when survival conditions deteriorate.',
    {
      targetName: z.string().optional(),
      swings: z.number().int().min(1).max(MAX_COMBAT_SWINGS).optional().default(2)
    },
    async ({ targetName, swings }) => {
      const bot = getBot();
      const target = bot.nearestEntity(entity =>
        entity.isValid && entity.position && isSupportedHostile(entity) &&
        (!targetName || entity.name === targetName)
      );
      if (!target) return factory.createResponse('No supported hostile target found.');
      const weapon = chooseWeapon(bot);
      const initial = observeWorld(bot);
      const distance = bot.entity.position.distanceTo(target.position);
      const blocked = getCombatBlockReason({
        health: initial.health, food: initial.food, oxygen: initial.oxygen,
        distance, targetName: target.name ?? '', hasWeapon: Boolean(weapon)
      });
      if (blocked) throw new Error(blocked);
      await bot.equip(weapon!, 'hand');
      let completed = 0;
      for (let index = 0; index < swings; index++) {
        const current = observeWorld(bot);
        if (!target.isValid || !target.position) break;
        const currentDistance = bot.entity.position.distanceTo(target.position);
        const reason = getCombatBlockReason({
          health: current.health, food: current.food, oxygen: current.oxygen,
          distance: currentDistance, targetName: target.name ?? '', hasWeapon: true
        });
        if (reason) break;
        bot.attack(target);
        completed++;
        await new Promise(resolve => setTimeout(resolve, SWING_DELAY_MS));
      }
      return factory.createResponse(JSON.stringify({
        target: target.name,
        requestedSwings: swings,
        swingsIssued: completed,
        remainingTargetValid: Boolean(target.isValid),
        botHealth: bot.health,
        botFood: bot.food,
        note: 'Attack commands issued; this server does not independently confirm target death or drops. Re-scan before further engagement.'
      }, null, 2));
    }
  );
}
