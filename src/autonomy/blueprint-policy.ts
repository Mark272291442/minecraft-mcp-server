export interface BlueprintBlock {
  x: number;
  y: number;
  z: number;
  block: string;
}
export interface BlueprintPlacement extends BlueprintBlock {
  index: number;
}
export interface BlueprintValidation {
  placements: BlueprintPlacement[];
  errors: string[];
}
const MAX_BLUEPRINT_BLOCKS = 64;
const MAX_BLUEPRINT_OFFSET = 16;

export function validateBlueprintJson(raw: string): BlueprintValidation {
  const errors: string[] = [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { placements: [], errors: ['Blueprint must be valid JSON.'] };
  }
  if (!parsed || typeof parsed !== 'object' || !Array.isArray((parsed as { blocks?: unknown }).blocks)) {
    return { placements: [], errors: ['Blueprint JSON must contain a blocks array.'] };
  }
  const blocks = (parsed as { blocks: unknown[] }).blocks;
  if (blocks.length === 0) errors.push('Blueprint has no blocks.');
  if (blocks.length > MAX_BLUEPRINT_BLOCKS) errors.push(`Blueprint exceeds the ${MAX_BLUEPRINT_BLOCKS}-block safety limit.`);
  const seen = new Set<string>();
  const placements: BlueprintPlacement[] = [];
  for (let index = 0; index < Math.min(blocks.length, MAX_BLUEPRINT_BLOCKS); index++) {
    const item = blocks[index];
    if (!item || typeof item !== 'object') { errors.push(`Block ${index} is not an object.`); continue; }
    const value = item as Record<string, unknown>;
    const { x, y, z, block } = value;
    if (![x,y,z].every(n => typeof n === 'number' && Number.isInteger(n))) {
      errors.push(`Block ${index} coordinates must be integers.`); continue;
    }
    if (Math.abs(x as number) > MAX_BLUEPRINT_OFFSET || Math.abs(z as number) > MAX_BLUEPRINT_OFFSET ||
        (y as number) < -8 || (y as number) > MAX_BLUEPRINT_OFFSET) {
      errors.push(`Block ${index} is outside the allowed relative bounds.`); continue;
    }
    if (typeof block !== 'string' || !/^[a-z0-9_]+$/.test(block)) {
      errors.push(`Block ${index} has an invalid namespaced block name.`); continue;
    }
    const key = `${x},${y},${z}`;
    if (seen.has(key)) { errors.push(`Duplicate blueprint coordinate: ${key}.`); continue; }
    seen.add(key);
    placements.push({ x: x as number, y: y as number, z: z as number, block, index });
  }
  return { placements, errors };
}
export function getBlueprintSafetyReason(input: {
  health: number; food: number; oxygen: number; distance: number;
}): string | undefined {
  if (input.health <= 10) return 'Building paused: health must be above 10.';
  if (input.food <= 8) return 'Building paused: hunger must be above 8.';
  if (input.oxygen < 30) return 'Building paused: oxygen is low.';
  if (input.distance < 0 || input.distance > 8) return 'Blueprint block is outside the safe eight-block work radius.';
  return undefined;
}

export interface BlueprintMaterialLine {
  block: string;
  required: number;
  inInventory: number;
  inNearbyStorage: number;
  combinedAvailable: number;
  shortage: number;
  storageTransferNeeded: number;
}
export function calculateBlueprintMaterialNeeds(
  required: Record<string, number>,
  inventory: Record<string, number>,
  storage: Record<string, number>
): BlueprintMaterialLine[] {
  return Object.entries(required).map(([block, count]) => {
    const inInventory = Math.max(0, inventory[block] ?? 0);
    const inNearbyStorage = Math.max(0, storage[block] ?? 0);
    const combinedAvailable = inInventory + inNearbyStorage;
    return {
      block, required: count, inInventory, inNearbyStorage, combinedAvailable,
      shortage: Math.max(0, count - combinedAvailable),
      storageTransferNeeded: Math.max(0, Math.min(inNearbyStorage, count - inInventory))
    };
  });
}
