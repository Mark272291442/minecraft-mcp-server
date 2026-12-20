import { z } from 'zod';
import type { Bot } from 'mineflayer';
import minecraftData from 'minecraft-data';
import { Vec3 } from 'vec3';
import pathfinderPkg from 'mineflayer-pathfinder';
import { ToolFactory } from '../tool-factory.js';
import { WorldMemory } from '../autonomy/world-memory.js';
import { observeWorld } from '../autonomy/world-observer.js';

const { goals } = pathfinderPkg;
const ORE_TIERS: Record<string, number> = {
  coal_ore: 0, deepslate_coal_ore: 0,
  copper_ore: 1, deepslate_copper_ore: 1,
  iron_ore: 1, deepslate_iron_ore: 1,
  lapis_ore: 1, deepslate_lapis_ore: 1,
  redstone_ore: 2, deepslate_redstone_ore: 2,
  gold_ore: 2, deepslate_gold_ore: 2,
  diamond_ore: 2, deepslate_diamond_ore: 2,
  emerald_ore: 2, deepslate_emerald_ore: 2,
  ancient_debris: 3
};
const PICKAXES = ['wooden_pickaxe', 'stone_pickaxe', 'iron_pickaxe', 'diamond_pickaxe', 'netherite_pickaxe'];
const ORE_APPROACH_TIMEOUT_MS = 30_000;
const LAVA_OFFSETS = [
  new Vec3(1, 0, 0), new Vec3(-1, 0, 0), new Vec3(0, 1, 0),
  new Vec3(0, -1, 0), new Vec3(0, 0, 1), new Vec3(0, 0, -1)
];

function bestPickaxe(bot: Bot): { item: ReturnType<Bot['inventory']['items']>[number]; tier: number } | undefined {
  const items = bot.inventory.items();
  for (let tier = PICKAXES.length - 1; tier >= 0; tier--) {
    const item = items.find(candidate => candidate.name === PICKAXES[tier]);
    if (item) return { item, tier };
  }
  return undefined;
}

function isLavaAdjacent(bot: Bot, position: Vec3): boolean {
  return LAVA_OFFSETS.some(offset => {
    const block = bot.blockAt(position.plus(offset));
    return block?.name === 'lava';
  });
}

export function registerMiningTools(factory: ToolFactory, getBot: () => Bot, memory: WorldMemory): void {
  factory.registerTool(
    'mine-nearby-resources',
    'Mine a small number of nearby exposed ore blocks. Uses a suitable pickaxe, refuses insufficient tool tiers, critical survival states and lava-adjacent ore, and records mined coordinates. This is deliberately not tunnel mining.',
    {
      resource: z.enum(Object.keys(ORE_TIERS) as [string, ...string[]]),
      count: z.number().int().min(1).max(8).optional().default(1),
      maxDistance: z.number().int().min(2).max(24).optional().default(12)
    },
    async ({ resource, count, maxDistance }) => {
      const bot = getBot();
      const data = minecraftData(bot.version);
      const blockId = data.blocksByName[resource]?.id;
      if (blockId === undefined) throw new Error(`Resource block ${resource} is unavailable in Minecraft data for ${bot.version}.`);
      const requiredTier = ORE_TIERS[resource];
      const pickaxe = bestPickaxe(bot);
      if (!pickaxe || pickaxe.tier < requiredTier) {
        const required = PICKAXES[requiredTier] ?? 'appropriate pickaxe';
        throw new Error(`Insufficient tool: ${resource} requires at least a ${required}; no blocks were mined.`);
      }
      const initial = observeWorld(bot);
      if (initial.health <= 10 || initial.food <= 8 || initial.oxygen < 30 || initial.hazards.includes('nearby_hostile')) {
        throw new Error('Mining refused: recover survival status and clear nearby hostile threats first.');
      }
      const mined: Array<{ x: number; y: number; z: number }> = [];
      const skipped: Array<{ position: { x: number; y: number; z: number }; reason: string }> = [];
      await bot.equip(pickaxe.item, 'hand');
      for (let index = 0; index < count; index++) {
        const target = bot.findBlock({ matching: blockId, maxDistance });
        if (!target) break;
        const pos = target.position.clone();
        const current = observeWorld(bot);
        if (current.health <= 10 || current.food <= 8 || current.oxygen < 30 || current.hazards.includes('nearby_hostile')) {
          skipped.push({ position: { x: pos.x, y: pos.y, z: pos.z }, reason: 'Survival or threat gate changed during mining.' });
          break;
        }
        if (isLavaAdjacent(bot, pos)) {
          skipped.push({ position: { x: pos.x, y: pos.y, z: pos.z }, reason: 'Adjacent lava detected; refusing to mine this block.' });
          break;
        }
        if (!bot.canSeeBlock(target)) {
          try {
            let timer: ReturnType<typeof setTimeout> | undefined;
            const navigation = bot.pathfinder.goto(new goals.GoalNear(pos.x, pos.y, pos.z, 2));
            try {
              await Promise.race([
                navigation,
                new Promise<never>((_, reject) => {
                  timer = setTimeout(() => {
                    bot.pathfinder.stop();
                    reject(new Error('Ore approach timed out; pathfinder stopped.'));
                  }, ORE_APPROACH_TIMEOUT_MS);
                })
              ]);
            } finally {
              if (timer) clearTimeout(timer);
            }
          } catch (error) {
            skipped.push({ position: { x: pos.x, y: pos.y, z: pos.z }, reason: `Could not reach ore safely: ${error instanceof Error ? error.message : String(error)}` });
            break;
          }
        }
        const block = bot.blockAt(pos);
        if (!block || block.name !== resource) {
          skipped.push({ position: { x: pos.x, y: pos.y, z: pos.z }, reason: 'Ore block changed or is no longer loaded.' });
          break;
        }
        if (isLavaAdjacent(bot, pos) || !bot.canDigBlock(block)) {
          skipped.push({ position: { x: pos.x, y: pos.y, z: pos.z }, reason: 'Ore became unsafe or cannot be mined with the equipped tool.' });
          break;
        }
        try {
          await bot.dig(block);
          mined.push({ x: pos.x, y: pos.y, z: pos.z });
          await memory.remember({
            category: 'resource',
            text: JSON.stringify({ event: 'ore_mined', block: resource, position: { x: pos.x, y: pos.y, z: pos.z } }),
            dimension: bot.game.dimension,
            position: { x: pos.x, y: pos.y, z: pos.z }
          });
        } catch (error) {
          skipped.push({ position: { x: pos.x, y: pos.y, z: pos.z }, reason: error instanceof Error ? error.message : String(error) });
          break;
        }
      }
      return factory.createResponse(JSON.stringify({
        resource, requested: count, mined: mined.length, minedPositions: mined, skipped,
        note: 'Only nearby exposed blocks are considered. No tunnels are dug and drops are not guaranteed until collected into inventory.'
      }, null, 2));
    }
  );
}
