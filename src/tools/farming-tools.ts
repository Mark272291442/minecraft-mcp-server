import { z } from 'zod';
import type { Bot } from 'mineflayer';
import minecraftData from 'minecraft-data';
import { Vec3 } from 'vec3';
import { ToolFactory } from '../tool-factory.js';
import { getFarmBlockReason, isCropMature, CROP_MATURITY, CROP_REPLANT_ITEM } from '../autonomy/farming-policy.js';
import { WorldMemory } from '../autonomy/world-memory.js';

type BlockLike = NonNullable<ReturnType<Bot['blockAt']>>;

function blockAge(block: BlockLike): number | undefined {
  const candidate = block as unknown as { getProperties?: () => Record<string, unknown> };
  const age = candidate.getProperties?.().age;
  return typeof age === 'number' ? age : undefined;
}

function inventoryItem(bot: Bot, name: string) {
  return bot.inventory.items().find(item => item.name === name);
}

function hasNearbyThreat(bot: Bot): boolean {
  const p = bot.entity.position;
  return Object.values(bot.entities).some(entity =>
    entity.isValid && entity.position && entity.type === 'mob' &&
    p.distanceTo(entity.position) <= 8 &&
    ['zombie','husk','drowned','skeleton','stray','creeper','spider','cave_spider','witch',
      'enderman','pillager','vindicator','ravager','phantom','blaze','ghast','magma_cube',
      'slime','wither_skeleton','piglin_brute','warden','breeze'].includes(entity.name ?? '')
  );
}

export function registerFarmingTools(factory: ToolFactory, getBot: () => Bot, memory: WorldMemory): void {
  factory.registerTool(
    'harvest-nearby-crops',
    'Harvest nearby mature wheat, carrots, potatoes, beetroot or nether wart. Replants the same crop when a suitable item remains in inventory. Does not navigate.',
    { maxCrops: z.number().int().min(1).max(8).optional().default(4) },
    async ({ maxCrops }) => {
      const bot = getBot();
      if (bot.health <= 6 || bot.food <= 4 || bot.oxygenLevel < 30) {
        return factory.createResponse('Farming paused: survival status is unsafe.');
      }
      if (hasNearbyThreat(bot)) return factory.createResponse('Farming paused: hostile mob detected within 8 blocks.');
      const mcData = minecraftData(bot.version);
      const harvested: string[] = [];
      const skipped: string[] = [];
      for (const cropName of Object.keys(CROP_MATURITY)) {
        if (harvested.length >= maxCrops) break;
        const cropId = mcData.blocksByName[cropName]?.id;
        if (cropId === undefined) continue;
        const positions = bot.findBlocks({ matching: cropId, maxDistance: 8, count: maxCrops * 2 });
        for (const position of positions) {
          if (harvested.length >= maxCrops) break;
          const crop = bot.blockAt(position);
          if (!crop || !isCropMature(crop.name, blockAge(crop))) continue;
          const distance = bot.entity.position.distanceTo(position);
          const reason = getFarmBlockReason({
            health: bot.health, food: bot.food, oxygen: bot.oxygenLevel, distance
          });
          if (reason) { skipped.push(`${crop.name}: ${reason}`); continue; }
          try {
            const base = bot.blockAt(position.offset(0, -1, 0));
            if (!base || !['farmland', 'soul_sand'].includes(base.name)) {
              skipped.push(`${crop.name} at ${position}: unsupported planting base`);
              continue;
            }
            await bot.dig(crop);
            const seedName = CROP_REPLANT_ITEM[crop.name];
            const seed = inventoryItem(bot, seedName);
            let replanted = false;
            if (seed && bot.blockAt(position)?.name === 'air') {
              await bot.equip(seed, 'hand');
              await bot.placeBlock(base, new Vec3(0, 1, 0));
              replanted = true;
            }
            harvested.push(`${crop.name} at ${position.x},${position.y},${position.z}${replanted ? ' (replanted)' : ''}`);
            await memory.remember({
              category: 'resource',
              text: `Harvested mature ${crop.name}${replanted ? ' and replanted it' : ''}.`,
              dimension: bot.game.dimension,
              position: { x: position.x, y: position.y, z: position.z }
            });
          } catch (error) {
            skipped.push(`${crop.name} at ${position}: ${error instanceof Error ? error.message : String(error)}`);
          }
        }
      }
      return factory.createResponse(JSON.stringify({ harvested, skipped, note: 'Harvested crop drops and replant success depend on server behavior; inspect inventory and crop state to verify.' }, null, 2));
    }
  );

  factory.registerTool(
    'plant-nearby-crops',
    'Plant available crop items on nearby empty farmland or soul sand. Does not navigate or till soil.',
    {
      crop: z.enum(['wheat','carrots','potatoes','beetroots','nether_wart']),
      maxPlots: z.number().int().min(1).max(8).optional().default(4)
    },
    async ({ crop, maxPlots }) => {
      const bot = getBot();
      if (bot.health <= 6 || bot.food <= 4 || bot.oxygenLevel < 30) {
        return factory.createResponse('Planting paused: survival status is unsafe.');
      }
      if (hasNearbyThreat(bot)) return factory.createResponse('Planting paused: hostile mob detected within 8 blocks.');
      const itemName = CROP_REPLANT_ITEM[crop];
      const item = inventoryItem(bot, itemName);
      if (!item) return factory.createResponse(`Missing planting item: ${itemName}`);
      const mcData = minecraftData(bot.version);
      const baseName = crop === 'nether_wart' ? 'soul_sand' : 'farmland';
      const baseId = mcData.blocksByName[baseName]?.id;
      if (baseId === undefined) return factory.createResponse(`This Minecraft version has no ${baseName} block data.`);
      const plots = bot.findBlocks({ matching: baseId, maxDistance: 8, count: 32 });
      const planted: string[] = [];
      for (const position of plots) {
        if (planted.length >= maxPlots) break;
        const distance = bot.entity.position.distanceTo(position);
        const reason = getFarmBlockReason({
          health: bot.health, food: bot.food, oxygen: bot.oxygenLevel, distance
        });
        if (reason) continue;
        const base = bot.blockAt(position);
        const above = bot.blockAt(position.offset(0, 1, 0));
        if (!base || !above || above.name !== 'air') continue;
        const available = inventoryItem(bot, itemName);
        if (!available) break;
        try {
          await bot.equip(available, 'hand');
          await bot.placeBlock(base, new Vec3(0, 1, 0));
          planted.push(`${crop} at ${position.x},${position.y + 1},${position.z}`);
          await memory.remember({
            category: 'resource',
            text: `Planted ${crop} on ${baseName}.`,
            dimension: bot.game.dimension,
            position: { x: position.x, y: position.y + 1, z: position.z }
          });
        } catch {
          // Continue only to another independent plot; never retry the same failed placement.
        }
      }
      return factory.createResponse(JSON.stringify({ planted, requested: maxPlots, note: 'Soil preparation, irrigation and growth timing are not automated.' }, null, 2));
    }
  );
}
