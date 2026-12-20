import { z } from 'zod';
import type { Bot } from 'mineflayer';
import minecraftData from 'minecraft-data';
import { Vec3 } from 'vec3';
import { ToolFactory } from '../tool-factory.js';
import { WorldMemory } from '../autonomy/world-memory.js';
import { validateBlueprintJson, getBlueprintSafetyReason } from '../autonomy/blueprint-policy.js';

const HOSTILES = new Set(['zombie','husk','drowned','skeleton','stray','creeper','spider','cave_spider',
  'witch','enderman','pillager','vindicator','ravager','phantom','blaze','ghast','magma_cube',
  'slime','wither_skeleton','piglin_brute','warden','breeze']);
const FACES = [
  new Vec3(0,-1,0), new Vec3(0,1,0), new Vec3(0,0,-1),
  new Vec3(0,0,1), new Vec3(-1,0,0), new Vec3(1,0,0)
];
function hasNearbyHostile(bot: Bot): boolean {
  const origin = bot.entity.position;
  return Object.values(bot.entities).some(entity =>
    entity.isValid && entity.position && entity.type === 'mob' &&
    origin.distanceTo(entity.position) <= 8 && HOSTILES.has(entity.name ?? '')
  );
}
function inventoryCount(bot: Bot, itemName: string): number {
  return bot.inventory.items().filter(item => item.name === itemName).reduce((sum,item) => sum + item.count, 0);
}
function parseAndValidate(raw: string) {
  const result = validateBlueprintJson(raw);
  if (result.errors.length) throw new Error(result.errors.join(' '));
  return result.placements;
}

export function registerBlueprintTools(factory: ToolFactory, getBot: () => Bot, memory: WorldMemory): void {
  factory.registerTool(
    'preview-blueprint',
    'Validate a small relative-coordinate JSON blueprint, inspect target blocks and calculate material requirements. This tool never places or breaks blocks.',
    {
      blueprintJson: z.string().min(2).max(16000),
      anchorX: z.number().int(), anchorY: z.number().int(), anchorZ: z.number().int()
    },
    async ({ blueprintJson, anchorX, anchorY, anchorZ }) => {
      const bot = getBot();
      const placements = parseAndValidate(blueprintJson);
      const mcData = minecraftData(bot.version);
      const materials: Record<string, number> = {};
      const occupied: string[] = [];
      const unknown: string[] = [];
      for (const entry of placements) {
        if (!mcData.blocksByName[entry.block]) { unknown.push(entry.block); continue; }
        materials[entry.block] = (materials[entry.block] ?? 0) + 1;
        const target = bot.blockAt(new Vec3(anchorX + entry.x, anchorY + entry.y, anchorZ + entry.z));
        if (!target) occupied.push(`${entry.index}:target chunk unavailable`);
        else if (target.name !== 'air' && target.name !== 'cave_air' && target.name !== 'void_air') {
          occupied.push(`${entry.index}:${target.name}`);
        }
      }
      const inventory = Object.fromEntries(Object.entries(materials).map(([block,count]) => {
        const itemName = mcData.itemsByName[block] ? block : '';
        return [block, { required: count, available: itemName ? inventoryCount(bot,itemName) : 0, itemName: itemName || null }];
      }));
      return factory.createResponse(JSON.stringify({
        blockCount: placements.length, anchor: { x: anchorX, y: anchorY, z: anchorZ },
        materials: inventory, occupiedOrUnloadedTargets: occupied, unknownBlocks: [...new Set(unknown)],
        note: 'Preview is advisory. Building requires target blocks to be loaded, empty, within eight blocks and supported by an adjacent solid reference block. Only ordinary placeable block items are supported.'
      }, null, 2));
    }
  );

  factory.registerTool(
    'build-blueprint-section',
    'Place a bounded section of an already-previewed small blueprint. Uses only blocks already in inventory, never breaks existing blocks, never scaffolds or navigates, and verifies each placement from the updated world state.',
    {
      blueprintJson: z.string().min(2).max(16000),
      anchorX: z.number().int(), anchorY: z.number().int(), anchorZ: z.number().int(),
      startIndex: z.number().int().min(0).optional().default(0),
      maxBlocks: z.number().int().min(1).max(16).optional().default(4)
    },
    async ({ blueprintJson, anchorX, anchorY, anchorZ, startIndex, maxBlocks }) => {
      const bot = getBot();
      if (bot.health <= 10 || bot.food <= 8 || bot.oxygenLevel < 30) {
        return factory.createResponse('Building paused: survival status is unsafe.');
      }
      if (hasNearbyHostile(bot)) return factory.createResponse('Building paused: hostile mob detected within 8 blocks.');
      const placements = parseAndValidate(blueprintJson);
      if (startIndex >= placements.length) return factory.createResponse('startIndex is beyond the end of this blueprint.');
      const mcData = minecraftData(bot.version);
      const section = placements.slice(startIndex, startIndex + maxBlocks);
      const placed: number[] = [];
      const skipped: string[] = [];
      for (const entry of section) {
        if (hasNearbyHostile(bot)) { skipped.push(`${entry.index}: hostile detected; stopped`); break; }
        if (bot.health <= 10 || bot.food <= 8 || bot.oxygenLevel < 30) {
          skipped.push(`${entry.index}: survival threshold reached; stopped`); break;
        }
        const targetPos = new Vec3(anchorX + entry.x, anchorY + entry.y, anchorZ + entry.z);
        const distance = bot.entity.position.distanceTo(targetPos);
        const safetyReason = getBlueprintSafetyReason({ health: bot.health, food: bot.food, oxygen: bot.oxygenLevel, distance });
        if (safetyReason) { skipped.push(`${entry.index}: ${safetyReason}`); continue; }
        const blockData = mcData.blocksByName[entry.block];
        if (!blockData) { skipped.push(`${entry.index}: unknown block ${entry.block}`); continue; }
        const itemData = mcData.itemsByName[entry.block];
        if (!itemData) { skipped.push(`${entry.index}: no directly placeable item mapping for ${entry.block}`); continue; }
        const current = bot.blockAt(targetPos);
        if (!current) { skipped.push(`${entry.index}: target chunk is not loaded`); continue; }
        if (!['air','cave_air','void_air'].includes(current.name)) {
          skipped.push(`${entry.index}: target occupied by ${current.name}; existing blocks are never overwritten`); continue;
        }
        const item = bot.inventory.items().find(stack => stack.name === entry.block);
        if (!item) { skipped.push(`${entry.index}: missing ${entry.block}`); continue; }
        const reference = FACES.map(face => ({ face, block: bot.blockAt(targetPos.minus(face)) }))
          .find(candidate => candidate.block && candidate.block.name !== 'air' &&
            candidate.block.name !== 'cave_air' && candidate.block.name !== 'void_air');
        if (!reference?.block) { skipped.push(`${entry.index}: no adjacent solid placement support; scaffolding is not automated`); continue; }
        try {
          await bot.equip(item, 'hand');
          await bot.lookAt(targetPos, true);
          const face = reference.face;
          await bot.placeBlock(reference.block, face);
          const after = bot.blockAt(targetPos);
          if (after?.name !== entry.block) {
            skipped.push(`${entry.index}: placement command returned but block verification failed (found ${after?.name ?? 'unloaded'})`);
            continue;
          }
          placed.push(entry.index);
          await memory.remember({
            category: 'structure',
            text: `Blueprint block verified: ${entry.block} at ${targetPos.x},${targetPos.y},${targetPos.z}.`,
            dimension: bot.game.dimension,
            position: { x: targetPos.x, y: targetPos.y, z: targetPos.z }
          });
        } catch (error) {
          skipped.push(`${entry.index}: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
      return factory.createResponse(JSON.stringify({
        placedIndices: placed, skipped, nextSuggestedIndex: startIndex + section.length,
        complete: startIndex + section.length >= placements.length && skipped.length === 0,
        note: 'Only the listed section was attempted. Re-run preview and inspect the structure before continuing; placement order and support requirements may require a revised blueprint.'
      }, null, 2));
    }
  );
}
