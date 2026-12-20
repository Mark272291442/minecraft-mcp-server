import { z } from 'zod';
import type { Bot } from 'mineflayer';
import { Vec3 } from 'vec3';
import { ToolFactory } from '../tool-factory.js';
import { WorldMemory } from '../autonomy/world-memory.js';
import { STORAGE_BLOCKS, getStorageBlockReason } from '../autonomy/storage-policy.js';

function nearbyThreat(bot: Bot): boolean {
  const p = bot.entity.position;
  const hostiles = new Set(['zombie','husk','drowned','skeleton','stray','creeper','spider','cave_spider',
    'witch','enderman','pillager','vindicator','ravager','phantom','blaze','ghast','magma_cube',
    'slime','wither_skeleton','piglin_brute','warden','breeze']);
  return Object.values(bot.entities).some(entity =>
    entity.isValid && entity.position && entity.type === 'mob' &&
    p.distanceTo(entity.position) <= 8 && hostiles.has(entity.name ?? '')
  );
}

function findContainer(bot: Bot, x: number, y: number, z: number) {
  const block = bot.blockAt(new Vec3(x, y, z));
  return block && STORAGE_BLOCKS.has(block.name) ? block : null;
}

export function registerStorageTools(factory: ToolFactory, getBot: () => Bot, memory: WorldMemory): void {
  factory.registerTool(
    'inspect-storage-container',
    'Inspect nearby chest, trapped chest or barrel contents without changing them.',
    { x: z.number().int(), y: z.number().int(), z: z.number().int() },
    async ({ x, y, z }) => {
      const bot = getBot();
      const block = findContainer(bot, x, y, z);
      if (!block) return factory.createResponse('No supported chest, trapped chest or barrel at those coordinates.');
      const distance = bot.entity.position.distanceTo(block.position);
      const reason = getStorageBlockReason({ health: bot.health, food: bot.food, oxygen: bot.oxygenLevel, distance });
      if (reason) return factory.createResponse(reason);
      if (nearbyThreat(bot)) return factory.createResponse('Storage inspection paused: hostile mob detected within 8 blocks.');
      const container = await bot.openContainer(block);
      try {
        const contents = container.containerItems().map(item => ({ name: item.name, count: item.count, slot: item.slot }));
        await memory.remember({
          category: 'structure',
          text: `Inspected ${block.name} at ${x},${y},${z}; observed ${contents.length} occupied stack(s).`,
          dimension: bot.game.dimension,
          position: { x, y, z }
        });
        return factory.createResponse(JSON.stringify({ container: block.name, position: { x, y, z }, contents }, null, 2));
      } finally {
        container.close();
      }
    }
  );

  factory.registerTool(
    'transfer-storage-items',
    'Deposit items from inventory into a nearby chest/barrel, or withdraw matching items from it. Moves only the requested item and bounded count.',
    {
      x: z.number().int(), y: z.number().int(), z: z.number().int(),
      direction: z.enum(['deposit','withdraw']),
      itemName: z.string().trim().min(1),
      count: z.number().int().min(1).max(64).optional().default(16)
    },
    async ({ x, y, z, direction, itemName, count }) => {
      const bot = getBot();
      const block = findContainer(bot, x, y, z);
      if (!block) return factory.createResponse('No supported chest, trapped chest or barrel at those coordinates.');
      const distance = bot.entity.position.distanceTo(block.position);
      const reason = getStorageBlockReason({ health: bot.health, food: bot.food, oxygen: bot.oxygenLevel, distance });
      if (reason) return factory.createResponse(reason);
      if (nearbyThreat(bot)) return factory.createResponse('Storage transfer paused: hostile mob detected within 8 blocks.');
      const container = await bot.openContainer(block);
      try {
        if (direction === 'deposit') {
          const item = bot.inventory.items().find(candidate => candidate.name === itemName);
          if (!item) return factory.createResponse(`No exact inventory item named ${itemName}.`);
          const amount = Math.min(count, item.count);
          await container.deposit(item.type, item.metadata ?? null, amount);
          await memory.remember({
            category: 'resource',
            text: `Deposited up to ${amount} ${itemName} into ${block.name} at ${x},${y},${z}.`,
            dimension: bot.game.dimension, position: { x, y, z }
          });
          return factory.createResponse(`Deposit command completed: ${amount} ${itemName} to container at ${x},${y},${z}. Inspect the container to verify final contents.`);
        }
        const item = container.containerItems().find(candidate => candidate.name === itemName);
        if (!item) return factory.createResponse(`No exact item named ${itemName} found in this container.`);
        const amount = Math.min(count, item.count);
        await container.withdraw(item.type, item.metadata ?? null, amount);
        await memory.remember({
          category: 'resource',
          text: `Withdrew up to ${amount} ${itemName} from ${block.name} at ${x},${y},${z}.`,
          dimension: bot.game.dimension, position: { x, y, z }
        });
        return factory.createResponse(`Withdrawal command completed: ${amount} ${itemName} from container at ${x},${y},${z}. Inspect inventory to verify final contents.`);
      } finally {
        container.close();
      }
    }
  );
}
