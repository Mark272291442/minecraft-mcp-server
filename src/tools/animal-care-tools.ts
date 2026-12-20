import { z } from 'zod';
import type { Bot } from 'mineflayer';
import { ToolFactory } from '../tool-factory.js';
import { WorldMemory } from '../autonomy/world-memory.js';
import { getAnimalCareBlockReason, getBreedingFood, BREEDING_FOOD } from '../autonomy/animal-care-policy.js';

type NearbyEntity = NonNullable<ReturnType<Bot['nearestEntity']>>;
const HOSTILES = new Set(['zombie','husk','drowned','skeleton','stray','creeper','spider','cave_spider',
  'witch','enderman','pillager','vindicator','ravager','phantom','blaze','ghast','magma_cube',
  'slime','wither_skeleton','piglin_brute','warden','breeze']);

function nearbyHostile(bot: Bot): boolean {
  const origin = bot.entity.position;
  return Object.values(bot.entities).some(entity =>
    entity.isValid && entity.position && entity.type === 'mob' &&
    origin.distanceTo(entity.position) <= 8 && HOSTILES.has(entity.name ?? '')
  );
}
function isFarmAnimal(entity: NearbyEntity): boolean {
  return entity.type === 'mob' && Boolean(entity.name && BREEDING_FOOD[entity.name]);
}
function getInventoryItem(bot: Bot, name: string) {
  return bot.inventory.items().find(item => item.name === name);
}

export function registerAnimalCareTools(factory: ToolFactory, getBot: () => Bot, memory: WorldMemory): void {
  factory.registerTool(
    'scan-farm-animals',
    'List nearby supported farm animals and their positions. This tool does not feed, move or breed them.',
    { radius: z.number().int().min(2).max(16).optional().default(8) },
    async ({ radius }) => {
      const bot = getBot();
      const origin = bot.entity.position;
      const animals = Object.values(bot.entities)
        .filter(entity => entity.isValid && entity.position && isFarmAnimal(entity))
        .map(entity => ({
          name: entity.name!,
          distance: Number(origin.distanceTo(entity.position).toFixed(1)),
          position: { x: Math.floor(entity.position.x), y: Math.floor(entity.position.y), z: Math.floor(entity.position.z) },
          supportedFood: getBreedingFood(entity.name!)
        }))
        .filter(animal => animal.distance <= radius)
        .sort((a,b) => a.name.localeCompare(b.name) || a.distance-b.distance);
      return factory.createResponse(JSON.stringify({ animals, note: 'Mineflayer entity metadata is not used here to certify adult age, breeding cooldown or love mode.' }, null, 2));
    }
  );

  factory.registerTool(
    'feed-animal-pair',
    'Attempt to feed two nearby valid animals of the selected species using an available supported breeding item. This is an explicit action; it does not guarantee breeding, because age, cooldown, enclosure and server rules may prevent it.',
    {
      animal: z.enum(['cow','sheep','goat','pig','chicken','rabbit','llama','mooshroom']),
      foodItem: z.string().trim().min(1).optional()
    },
    async ({ animal, foodItem }) => {
      const bot = getBot();
      if (bot.health <= 6 || bot.food <= 4 || bot.oxygenLevel < 30) {
        return factory.createResponse('Animal care paused: survival status is unsafe.');
      }
      if (nearbyHostile(bot)) return factory.createResponse('Animal care paused: hostile mob detected within 8 blocks.');
      const candidates = Object.values(bot.entities)
        .filter((entity): entity is NearbyEntity => entity.isValid && Boolean(entity.position) && entity.type === 'mob' && entity.name === animal)
        .map(entity => ({ entity, distance: bot.entity.position.distanceTo(entity.position) }))
        .filter(candidate => candidate.distance <= 6)
        .sort((a,b) => a.distance-b.distance);
      if (candidates.length < 2) return factory.createResponse(`Need two ${animal} entities within six blocks; found ${candidates.length}.`);
      const selectedFood = foodItem ?? getBreedingFood(animal).find(name => getInventoryItem(bot, name));
      if (!selectedFood || !getBreedingFood(animal).includes(selectedFood)) {
        return factory.createResponse(`No supported breeding food selected or available. Supported food: ${getBreedingFood(animal).join(', ')}.`);
      }
      const stack = getInventoryItem(bot, selectedFood);
      if (!stack || stack.count < 2) return factory.createResponse(`Need at least two ${selectedFood}; inventory does not have enough.`);
      const pair = candidates.slice(0, 2);
      for (const candidate of pair) {
        const reason = getAnimalCareBlockReason({
          health: bot.health, food: bot.food, oxygen: bot.oxygenLevel, distance: candidate.distance
        });
        if (reason) return factory.createResponse(reason);
      }
      await bot.equip(stack, 'hand');
      let fed = 0;
      for (const candidate of pair) {
        if (!candidate.entity.isValid || !candidate.entity.position) continue;
        if (nearbyHostile(bot)) break;
        const reason = getAnimalCareBlockReason({
          health: bot.health, food: bot.food, oxygen: bot.oxygenLevel,
          distance: bot.entity.position.distanceTo(candidate.entity.position)
        });
        if (reason) break;
        await bot.activateEntity(candidate.entity);
        fed++;
      }
      await memory.remember({
        category: 'resource',
        text: `Issued feeding interaction to ${fed} ${animal} animal(s) using ${selectedFood}; breeding result not independently verified.`,
        dimension: bot.game.dimension,
        position: { x: Math.floor(bot.entity.position.x), y: Math.floor(bot.entity.position.y), z: Math.floor(bot.entity.position.z) }
      });
      return factory.createResponse(JSON.stringify({
        animal, foodItem: selectedFood, feedingInteractionsIssued: fed,
        requestedAnimals: 2,
        note: 'Interactions are not proof of love mode or a baby. Re-scan the area and verify the animal count before another feeding action.'
      }, null, 2));
    }
  );
}
