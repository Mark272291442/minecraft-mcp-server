import { z } from 'zod';
import type { Bot } from 'mineflayer';
import minecraftData from 'minecraft-data';
import pathfinderPkg from 'mineflayer-pathfinder';
import { Vec3 } from 'vec3';
import { ToolFactory } from '../tool-factory.js';
import { WorldMemory } from '../autonomy/world-memory.js';
import { observeWorld } from '../autonomy/world-observer.js';
import { GATHERABLE_BLOCKS, getGatherToolNames, countInventoryItem } from '../autonomy/resource-gathering-policy.js';

const { goals } = pathfinderPkg;
const GATHER_TIMEOUT_MS = 30_000;
const LAVA_OFFSETS = [new Vec3(1,0,0),new Vec3(-1,0,0),new Vec3(0,1,0),new Vec3(0,-1,0),new Vec3(0,0,1),new Vec3(0,0,-1)];

function safeToGather(bot: Bot): boolean {
  const state = observeWorld(bot);
  return state.health > 10 && state.food > 8 && state.oxygen >= 30 && !state.hazards.includes('nearby_hostile');
}
function bestTool(bot: Bot, kind: 'axe' | 'pickaxe' | 'hand') {
  const names = getGatherToolNames(kind);
  return names.map(name => bot.inventory.items().find(item => item.name === name)).find(Boolean);
}
function lavaAdjacent(bot: Bot, pos: Vec3): boolean {
  return LAVA_OFFSETS.some(offset => bot.blockAt(pos.plus(offset))?.name === 'lava');
}

export function registerResourceGatheringTools(factory: ToolFactory, getBot: () => Bot, memory: WorldMemory): void {
  factory.registerTool(
    'gather-nearby-materials',
    'Safely gather a bounded amount of common nearby building materials: logs, stone variants, cobblestone, dirt, sand and gravel. Uses an appropriate tool when available, approaches with a timeout, waits for drops and reports actual inventory gain. It does not tunnel mine.',
    {
      block: z.enum(Object.keys(GATHERABLE_BLOCKS) as [string, ...string[]]),
      count: z.number().int().min(1).max(8).optional().default(1),
      maxDistance: z.number().int().min(2).max(16).optional().default(10)
    },
    async ({ block: blockName, count, maxDistance }) => {
      const bot = getBot();
      if (!safeToGather(bot)) throw new Error('Gathering refused: health, hunger, oxygen or nearby-hostile safety gate failed.');
      const rule = GATHERABLE_BLOCKS[blockName];
      const data = minecraftData(bot.version);
      const blockId = data.blocksByName[blockName]?.id;
      if (blockId === undefined) throw new Error(`Block ${blockName} is not available for Minecraft ${bot.version}.`);
      const tool = bestTool(bot, rule.tool);
      if (rule.tool !== 'hand' && !tool) throw new Error(`A suitable ${rule.tool} is required; no blocks were touched.`);
      if (tool) await bot.equip(tool, 'hand');
      const gathered: Array<{ position: {x:number;y:number;z:number}; expectedDrop: string; inventoryGain: number }> = [];
      const skipped: string[] = [];
      for (let i=0;i<count;i++) {
        if (!safeToGather(bot)) { skipped.push('Stopped because survival or hostile-threat conditions became unsafe.'); break; }
        const target = bot.findBlock({ matching: blockId, maxDistance });
        if (!target) { skipped.push(`No ${blockName} found within ${maxDistance} blocks.`); break; }
        const pos = target.position.clone();
        if (lavaAdjacent(bot,pos)) { skipped.push(`Refused ${blockName} at ${pos.x},${pos.y},${pos.z}: adjacent lava.`); break; }
        if (!bot.canSeeBlock(target)) {
          let timer: ReturnType<typeof setTimeout> | undefined;
          const navigation = bot.pathfinder.goto(new goals.GoalNear(pos.x,pos.y,pos.z,2));
          try {
            await Promise.race([navigation,new Promise<never>((_,reject)=>{timer=setTimeout(()=>{bot.pathfinder.stop();reject(new Error('Gather approach timed out; pathfinder stopped.'));},GATHER_TIMEOUT_MS);})]);
          } finally { if(timer) clearTimeout(timer); }
        }
        if (!safeToGather(bot)) { skipped.push('Stopped after approach because safety conditions changed.'); break; }
        const current = bot.blockAt(pos);
        if (!current || current.name !== blockName || !bot.canDigBlock(current) || lavaAdjacent(bot,pos)) {
          skipped.push('Target changed, became unsafe or cannot be harvested.'); break;
        }
        const before = countInventoryItem(bot.inventory.items(),rule.drop);
        try {
          await bot.dig(current);
          await bot.waitForTicks(20);
          const after = countInventoryItem(bot.inventory.items(),rule.drop);
          const gain = Math.max(0,after-before);
          gathered.push({position:{x:pos.x,y:pos.y,z:pos.z},expectedDrop:rule.drop,inventoryGain:gain});
          await memory.remember({
            category:'resource',
            text:JSON.stringify({event:'material_gathered',block:blockName,expectedDrop:rule.drop,inventoryGain:gain,position:{x:pos.x,y:pos.y,z:pos.z}}),
            dimension:bot.game.dimension,
            position:{x:pos.x,y:pos.y,z:pos.z}
          });
          if (gain === 0) { skipped.push('Block was broken but no matching item gain was observed; stopping to avoid repeated uncollected drops.'); break; }
        } catch(error) {
          skipped.push(error instanceof Error ? error.message : String(error)); break;
        }
      }
      return factory.createResponse(JSON.stringify({
        block:blockName,requested:count,blocksBroken:gathered.length,
        verifiedInventoryGain:gathered.reduce((sum,item)=>sum+item.inventoryGain,0),
        gathered,skipped,
        note:'Inventory gain is measured by exact expected-drop item name after a short pickup wait. It does not prove that every nearby drop was collected.'
      },null,2));
    }
  );
}
