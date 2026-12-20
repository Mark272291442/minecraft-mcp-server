import { z } from 'zod';
import type { Bot } from 'mineflayer';
import { ToolFactory } from '../tool-factory.js';
import { WorldMemory, type MemoryCategory } from '../autonomy/world-memory.js';
import { observeWorld } from '../autonomy/world-observer.js';

const categories = ['location', 'resource', 'threat', 'death', 'structure', 'biome', 'plan', 'note'] as const;

export function registerAutonomyTools(
  factory: ToolFactory,
  getBot: () => Bot,
  memory: WorldMemory
): void {
  factory.registerTool(
    'get-agent-world-state',
    'Get a structured survival snapshot: health, hunger, oxygen, inventory, nearby entities and hazards.',
    {},
    async () => {
      const snapshot = observeWorld(getBot());
      return factory.createResponse(JSON.stringify(snapshot, null, 2));
    }
  );

  factory.registerTool(
    'remember-world-fact',
    'Persist a fact about this Minecraft world for future sessions, such as a base, resource cache, death location, discovered biome or plan.',
    {
      category: z.enum(categories).default('note'),
      text: z.string().min(1).max(2000),
      x: z.number().finite().optional(),
      y: z.number().finite().optional(),
      z: z.number().finite().optional()
    },
    async ({ category, text, x, y, z }) => {
      const bot = getBot();
      const position = x !== undefined && y !== undefined && z !== undefined
        ? { x, y, z }
        : undefined;
      const entry = await memory.remember({
        category: category as MemoryCategory,
        text,
        dimension: bot.game.dimension,
        position
      });
      return factory.createResponse(`Saved world memory (${entry.category}) at ${new Date(entry.timestamp).toISOString()}: ${entry.text}`);
    }
  );

  factory.registerTool(
    'recall-world-memory',
    'Search persistent world knowledge from earlier sessions.',
    {
      query: z.string().optional().default(''),
      category: z.enum(categories).optional(),
      limit: z.number().int().min(1).max(100).optional().default(30)
    },
    async ({ query, category, limit }) => {
      const entries = await memory.search(query, category, limit);
      if (entries.length === 0) return factory.createResponse('No matching world memories found.');
      return factory.createResponse(entries.map(entry =>
        `[${entry.category}] ${new Date(entry.timestamp).toISOString()} ${entry.dimension ?? ''} ${entry.position ? `@${entry.position.x},${entry.position.y},${entry.position.z}` : ''} — ${entry.text}`
      ).join('\n'));
    }
  );
}
