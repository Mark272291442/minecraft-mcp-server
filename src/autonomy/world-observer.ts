import type { Bot } from 'mineflayer';

export interface AgentWorldSnapshot {
  capturedAt: number;
  username: string;
  dimension: string;
  position: { x: number; y: number; z: number };
  health: number;
  food: number;
  oxygen: number;
  gameMode: string;
  inventory: Array<{ name: string; count: number }>;
  nearbyEntities: Array<{ name: string; kind: string; distance: number; position: { x: number; y: number; z: number } }>;
  hazards: string[];
}

const HOSTILE_NAMES = new Set([
  'zombie', 'husk', 'drowned', 'skeleton', 'stray', 'creeper', 'spider',
  'cave_spider', 'witch', 'enderman', 'pillager', 'vindicator', 'ravager',
  'phantom', 'blaze', 'ghast', 'magma_cube', 'slime', 'wither_skeleton',
  'piglin_brute', 'warden', 'breeze'
]);

export function observeWorld(bot: Bot): AgentWorldSnapshot {
  const position = bot.entity.position;
  const inventory = bot.inventory.items().map(item => ({ name: item.name, count: item.count }));
  const allNearbyEntities = Object.values(bot.entities)
    .filter(entity => entity !== bot.entity && entity.isValid && entity.position)
    .map(entity => ({
      name: entity.name || (entity as typeof entity & { username?: string }).username || entity.type,
      kind: entity.type,
      distance: Number(position.distanceTo(entity.position).toFixed(1)),
      position: {
        x: Math.floor(entity.position.x),
        y: Math.floor(entity.position.y),
        z: Math.floor(entity.position.z)
      }
    }))
    .filter(entity => entity.distance <= 16)
    .sort((a, b) => a.distance - b.distance);
  const nearbyEntities = allNearbyEntities.slice(0, 20);

  const hazards: string[] = [];
  if (bot.health <= 6) hazards.push('critical_health');
  else if (bot.health <= 12) hazards.push('low_health');
  if (bot.food <= 6) hazards.push('critical_hunger');
  else if (bot.food <= 14) hazards.push('low_hunger');
  if (bot.oxygenLevel !== undefined && bot.oxygenLevel < 15) hazards.push('low_oxygen');
  if (allNearbyEntities.some(entity => HOSTILE_NAMES.has(entity.name))) hazards.push('nearby_hostile');

  return {
    capturedAt: Date.now(),
    username: bot.username,
    dimension: bot.game.dimension,
    position: { x: Math.floor(position.x), y: Math.floor(position.y), z: Math.floor(position.z) },
    health: bot.health,
    food: bot.food,
    oxygen: bot.oxygenLevel,
    gameMode: String(bot.game.gameMode),
    inventory,
    nearbyEntities,
    hazards
  };
}
