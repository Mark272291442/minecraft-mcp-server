import { z } from 'zod';
import type { Bot } from 'mineflayer';
import minecraftData from 'minecraft-data';
import { Vec3 } from 'vec3';
import { ToolFactory } from '../tool-factory.js';
import { WorldMemory } from '../autonomy/world-memory.js';
import { validateBlueprintJson, getBlueprintSafetyReason, calculateBlueprintMaterialNeeds } from '../autonomy/blueprint-policy.js';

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
    'plan-blueprint-materials',
    'Calculate blueprint material shortages using bot inventory and nearby chest, trapped chest and barrel contents. Opens containers read-only and never transfers items.',
    {
      blueprintJson: z.string().min(2).max(16000),
      storageRadius: z.number().int().min(2).max(16).optional().default(10)
    },
    async ({ blueprintJson, storageRadius }) => {
      const bot = getBot();
      const placements = parseAndValidate(blueprintJson);
      const mcData = minecraftData(bot.version);
      const required: Record<string, number> = {};
      for (const entry of placements) {
        if (mcData.blocksByName[entry.block]) required[entry.block] = (required[entry.block] ?? 0) + 1;
      }
      const inventory = Object.fromEntries(Object.keys(required).map(name => [name, inventoryCount(bot, name)]));
      const storage: Record<string, number> = {};
      const inspected: string[] = [];
      const failed: string[] = [];
      const storageNames = ['chest', 'trapped_chest', 'barrel'];
      const storageIds = storageNames.map(name => mcData.blocksByName[name]?.id).filter((id): id is number => typeof id === 'number');
      const positions = storageIds.length ? bot.findBlocks({ matching: storageIds, maxDistance: storageRadius, count: 24 }) : [];
      for (const position of positions) {
        if (hasNearbyHostile(bot)) {
          failed.push('Stopped scanning containers because a hostile mob is nearby.');
          break;
        }
        const block = bot.blockAt(position);
        if (!block || !storageNames.includes(block.name)) continue;
        const key = `${block.name}@${position.x},${position.y},${position.z}`;
        try {
          const container = await bot.openContainer(block);
          try {
            for (const item of container.containerItems()) {
              if (item) storage[item.name] = (storage[item.name] ?? 0) + item.count;
            }
            inspected.push(key);
          } finally {
            container.close();
          }
        } catch (error) {
          failed.push(`${key}: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
      const materials = calculateBlueprintMaterialNeeds(required, inventory, storage).map(line => ({
        ...line,
        directlyPlaceableItem: Boolean(mcData.itemsByName[line.block])
      }));
      const unsupported = materials.filter(item => !item.directlyPlaceableItem).map(item => item.block);
      return factory.createResponse(JSON.stringify({
        blueprintBlockCount: placements.length,
        materials,
        totalShortageUnits: materials.reduce((sum,item) => sum + item.shortage, 0),
        inspectedContainers: inspected,
        containerScanErrors: failed,
        unsupportedDirectPlacementItems: unsupported,
        nextActions: [
          'Transfer required items from nearby storage into inventory before building.',
          'Gather or craft any remaining shortage; this tool does not gather, craft or transfer items.',
          'Run preview-blueprint again, then build in small verified sections.'
        ],
        note: 'Counts are exact item-name matches only. The scan is limited to loaded containers within the requested radius; uninspected storage and recipe conversions are not included.'
      }, null, 2));
    }
  );

  factory.registerTool(
    'withdraw-blueprint-materials',
    'Automatically withdraw exact-name blueprint block items from nearby chests, trapped chests and barrels into inventory. Bounded to the blueprint size and nearby storage; does not craft, gather from the world or build.',
    {
      blueprintJson: z.string().min(2).max(16000),
      storageRadius: z.number().int().min(2).max(8).optional().default(8)
    },
    async ({ blueprintJson, storageRadius }) => {
      const bot = getBot();
      if (bot.health <= 10 || bot.food <= 8 || bot.oxygenLevel < 30) {
        return factory.createResponse('Storage withdrawal paused: health, hunger or oxygen is below the safe threshold.');
      }
      if (hasNearbyHostile(bot)) return factory.createResponse('Storage withdrawal paused: hostile mob detected within 8 blocks.');
      const placements = parseAndValidate(blueprintJson);
      const mcData = minecraftData(bot.version);
      const required: Record<string, number> = {};
      for (const entry of placements) {
        if (mcData.itemsByName[entry.block]) required[entry.block] = (required[entry.block] ?? 0) + 1;
      }
      const totalRequired = Object.values(required).reduce((sum, count) => sum + count, 0);
      if (totalRequired > 64) return factory.createResponse('Withdrawal refused: blueprint material limit exceeds 64 items.');
      const storageNames = ['chest', 'trapped_chest', 'barrel'];
      const storageIds = storageNames.map(name => mcData.blocksByName[name]?.id)
        .filter((id): id is number => typeof id === 'number');
      const positions = storageIds.length
        ? bot.findBlocks({ matching: storageIds, maxDistance: storageRadius, count: 24 })
        : [];
      const withdrawn: Record<string, number> = {};
      const errors: string[] = [];
      const inspected: string[] = [];
      for (const position of positions) {
        if (hasNearbyHostile(bot)) {
          errors.push('Stopped: hostile mob detected during storage withdrawal.');
          break;
        }
        if (bot.health <= 10 || bot.food <= 8 || bot.oxygenLevel < 30) {
          errors.push('Stopped: survival threshold changed during storage withdrawal.');
          break;
        }
        const block = bot.blockAt(position);
        if (!block || !storageNames.includes(block.name)) continue;
        if (bot.entity.position.distanceTo(block.position) > 8) continue;
        const key = `${block.name}@${position.x},${position.y},${position.z}`;
        try {
          const container = await bot.openContainer(block);
          try {
            inspected.push(key);
            for (const [itemName, needed] of Object.entries(required)) {
              let remaining = needed - inventoryCount(bot, itemName);
              while (remaining > 0) {
                const stack = container.containerItems().find(item => item?.name === itemName);
                if (!stack || stack.count <= 0) break;
                const amount = Math.min(remaining, stack.count);
                await container.withdraw(stack.type, stack.metadata ?? null, amount);
                withdrawn[itemName] = (withdrawn[itemName] ?? 0) + amount;
                remaining = needed - inventoryCount(bot, itemName);
              }
            }
          } finally {
            container.close();
          }
        } catch (error) {
          errors.push(`${key}: ${error instanceof Error ? error.message : String(error)}`);
        }
        if (Object.entries(required).every(([name, needed]) => inventoryCount(bot, name) >= needed)) break;
      }
      const remaining = Object.fromEntries(Object.entries(required)
        .map(([name, needed]) => [name, Math.max(0, needed - inventoryCount(bot, name))])
        .filter(([, shortage]) => Number(shortage) > 0));
      await memory.remember({
        category: 'resource',
        text: JSON.stringify({ event: 'blueprint_storage_withdrawal', withdrawn, remaining, inspected }),
        dimension: bot.game.dimension,
        position: { x: Math.floor(bot.entity.position.x), y: Math.floor(bot.entity.position.y), z: Math.floor(bot.entity.position.z) }
      });
      return factory.createResponse(JSON.stringify({
        withdrawn,
        remainingShortages: remaining,
        inspectedContainers: inspected,
        errors,
        completeFromInventory: Object.keys(remaining).length === 0,
        note: 'Only exact-name directly placeable block items were withdrawn. Verify inventory before building; this tool does not craft, gather missing world resources or transfer items from containers beyond the nearby loaded scan.'
      }, null, 2));
    }
  );

  factory.registerTool(
    'craft-blueprint-materials',
    'Craft directly craftable blueprint block items from materials already in inventory. Uses at most 24 crafting operations, checks survival and nearby hostiles between operations, and reports measured inventory counts. It does not withdraw storage items, gather resources or build.',
    {
      blueprintJson: z.string().min(2).max(16000),
      maxCraftOperations: z.number().int().min(1).max(24).optional().default(12)
    },
    async ({ blueprintJson, maxCraftOperations }) => {
      const bot = getBot();
      if (bot.health <= 10 || bot.food <= 8 || bot.oxygenLevel < 30) {
        return factory.createResponse('Crafting paused: health, hunger or oxygen is below the safe threshold.');
      }
      if (hasNearbyHostile(bot)) return factory.createResponse('Crafting paused: hostile mob detected within 8 blocks.');
      const placements = parseAndValidate(blueprintJson);
      const mcData = minecraftData(bot.version);
      const required: Record<string, number> = {};
      for (const entry of placements) {
        if (mcData.blocksByName[entry.block] && mcData.itemsByName[entry.block]) {
          required[entry.block] = (required[entry.block] ?? 0) + 1;
        }
      }
      const tableId = mcData.blocksByName.crafting_table?.id;
      const table = typeof tableId === 'number'
        ? bot.findBlock({ matching: tableId, maxDistance: 8 })
        : null;
      const crafted: Record<string, number> = {};
      const unavailable: Record<string, number> = {};
      const errors: string[] = [];
      let operations = 0;
      for (const [itemName, needed] of Object.entries(required)) {
        while (inventoryCount(bot, itemName) < needed && operations < maxCraftOperations) {
          if (bot.health <= 10 || bot.food <= 8 || bot.oxygenLevel < 30 || hasNearbyHostile(bot)) {
            errors.push('Stopped because survival or hostile-threat conditions became unsafe.');
            break;
          }
          const itemData = mcData.itemsByName[itemName];
          if (!itemData) break;
          let recipes;
          try {
            recipes = bot.recipesFor(itemData.id, null, 1, table ?? null);
          } catch (error) {
            errors.push(`${itemName}: recipe lookup failed: ${error instanceof Error ? error.message : String(error)}`);
            break;
          }
          if (!recipes || recipes.length === 0) {
            unavailable[itemName] = needed - inventoryCount(bot, itemName);
            break;
          }
          try {
            await bot.craft(recipes[0], 1, table ?? undefined);
            operations++;
            crafted[itemName] = (crafted[itemName] ?? 0) + 1;
          } catch (error) {
            errors.push(`${itemName}: crafting failed: ${error instanceof Error ? error.message : String(error)}`);
            break;
          }
        }
        if (operations >= maxCraftOperations) break;
      }
      const remaining = Object.fromEntries(Object.entries(required)
        .map(([name, needed]) => [name, Math.max(0, needed - inventoryCount(bot, name))])
        .filter(([, shortage]) => Number(shortage) > 0));
      await memory.remember({
        category: 'resource',
        text: JSON.stringify({ event: 'blueprint_material_crafting', crafted, remaining, operations }),
        dimension: bot.game.dimension,
        position: { x: Math.floor(bot.entity.position.x), y: Math.floor(bot.entity.position.y), z: Math.floor(bot.entity.position.z) }
      });
      return factory.createResponse(JSON.stringify({
        crafted,
        craftingOperations: operations,
        remainingShortages: remaining,
        recipesUnavailable: unavailable,
        errors,
        completeFromInventory: Object.keys(remaining).length === 0,
        note: 'Only direct recipes returned by Mineflayer for the exact block item were attempted, using ingredients already in inventory. No storage withdrawal, world gathering, multi-step ingredient crafting or building was performed. Verify the inventory and run preview-blueprint again.'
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
