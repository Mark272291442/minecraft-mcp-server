import { z } from 'zod';
import type { Bot } from 'mineflayer';
import pathfinderPkg from 'mineflayer-pathfinder';
import minecraftData from 'minecraft-data';
import { Vec3 } from 'vec3';
import { ToolFactory } from '../tool-factory.js';
import { WorldMemory } from '../autonomy/world-memory.js';
import { observeWorld } from '../autonomy/world-observer.js';

const { goals } = pathfinderPkg;
const MAX_WAYPOINT_DISTANCE = 128;
const DEFAULT_TIMEOUT_MS = 45_000;
const MAX_TIMEOUT_MS = 120_000;

const LANDMARK_BLOCKS = [
  'oak_log', 'spruce_log', 'birch_log', 'jungle_log', 'acacia_log', 'dark_oak_log',
  'mangrove_log', 'cherry_log', 'pale_oak_log',
  'coal_ore', 'deepslate_coal_ore', 'iron_ore', 'deepslate_iron_ore',
  'copper_ore', 'deepslate_copper_ore', 'gold_ore', 'deepslate_gold_ore',
  'redstone_ore', 'deepslate_redstone_ore', 'lapis_ore', 'deepslate_lapis_ore',
  'diamond_ore', 'deepslate_diamond_ore', 'emerald_ore', 'deepslate_emerald_ore',
  'ancient_debris', 'obsidian', 'crafting_table', 'furnace', 'chest',
  'hay_block', 'wheat', 'carrots', 'potatoes', 'beetroots'
] as const;

export function registerExplorationTools(
  factory: ToolFactory,
  getBot: () => Bot,
  memory: WorldMemory
): void {
  factory.registerTool(
    'navigate-to-waypoint',
    'Safely pathfind to a waypoint using Mineflayer Pathfinder. Refuses long trips and critical survival states, applies a timeout, stops movement on timeout, and remembers successful waypoints.',
    {
      x: z.number().finite(),
      y: z.number().finite(),
      z: z.number().finite(),
      range: z.number().int().min(1).max(8).optional().default(2),
      timeoutMs: z.number().int().min(1000).max(MAX_TIMEOUT_MS).optional().default(DEFAULT_TIMEOUT_MS),
      label: z.string().max(120).optional().default('waypoint')
    },
    async ({ x, y, z, range, timeoutMs, label }) => {
      const bot = getBot();
      const start = bot.entity.position;
      const target = new Vec3(Math.floor(x), Math.floor(y), Math.floor(z));
      const distance = start.distanceTo(target);
      if (distance > MAX_WAYPOINT_DISTANCE) {
        throw new Error(`Waypoint is ${Math.round(distance)} blocks away; maximum safe leg is ${MAX_WAYPOINT_DISTANCE}. Split the journey into shorter legs.`);
      }
      const snapshot = observeWorld(bot);
      if (snapshot.health <= 6 || snapshot.food <= 6 || snapshot.oxygen < 15) {
        throw new Error('Navigation blocked by critical survival state. Recover health, hunger or oxygen first.');
      }
      if (snapshot.hazards.includes('nearby_hostile')) {
        throw new Error('Navigation blocked: hostile entity detected within observation range. Reassess or retreat before travelling.');
      }
      let timer: ReturnType<typeof setTimeout> | undefined;
      let timedOut = false;
      const navigation = bot.pathfinder.goto(new goals.GoalNear(target.x, target.y, target.z, range));
      try {
        await Promise.race([
          navigation,
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => {
              timedOut = true;
              bot.pathfinder.stop();
              reject(new Error(`Navigation timed out after ${timeoutMs}ms; pathfinder stopped.`));
            }, timeoutMs);
          })
        ]);
        const p = bot.entity.position;
        const reached = { x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) };
        await memory.remember({
          category: 'location',
          text: JSON.stringify({ label, target: { x: target.x, y: target.y, z: target.z }, reached, distanceFromStart: Math.round(distance) }),
          dimension: bot.game.dimension,
          position: reached
        });
        return factory.createResponse(JSON.stringify({ success: true, label, target: { x: target.x, y: target.y, z: target.z }, reached, distanceFromStart: Math.round(distance) }, null, 2));
      } catch (error) {
        if (timedOut) navigation.catch(() => undefined);
        throw error;
      } finally {
        if (timer) clearTimeout(timer);
      }
    }
  );

  factory.registerTool(
    'survey-nearby-landmarks',
    'Survey nearby known resource, utility, farm and structure blocks using the active Minecraft version registry. Saves discovered coordinates as world memories; it does not mine or modify blocks.',
    {
      radius: z.number().int().min(4).max(64).optional().default(32),
      perTypeLimit: z.number().int().min(1).max(10).optional().default(3)
    },
    async ({ radius, perTypeLimit }) => {
      const bot = getBot();
      const data = minecraftData(bot.version);
      const found: Array<{ block: string; positions: Array<{ x: number; y: number; z: number }> }> = [];
      for (const name of LANDMARK_BLOCKS) {
        const blockId = data.blocksByName[name]?.id;
        if (blockId === undefined) continue;
        const positions = bot.findBlocks({
          point: bot.entity.position,
          matching: blockId,
          maxDistance: radius,
          count: perTypeLimit
        });
        if (positions.length === 0) continue;
        const coords = positions.map(pos => ({ x: pos.x, y: pos.y, z: pos.z }));
        found.push({ block: name, positions: coords });
        await memory.remember({
          category: name.includes('ore') || name === 'ancient_debris' ? 'resource' : 'structure',
          text: JSON.stringify({ block: name, positions: coords, surveyRadius: radius }),
          dimension: bot.game.dimension,
          position: coords[0]
        });
      }
      return factory.createResponse(JSON.stringify({
        surveyedAt: new Date().toISOString(),
        dimension: bot.game.dimension,
        origin: { x: Math.floor(bot.entity.position.x), y: Math.floor(bot.entity.position.y), z: Math.floor(bot.entity.position.z) },
        radius,
        landmarks: found,
        note: 'Only currently loaded and searchable nearby blocks are included; this is not a complete world map or biome scan.'
      }, null, 2));
    }
  );
}
