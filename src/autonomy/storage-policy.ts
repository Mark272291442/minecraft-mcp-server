export const STORAGE_BLOCKS = new Set(['chest', 'trapped_chest', 'barrel']);
export function getStorageBlockReason(input: {
  health: number; food: number; oxygen: number; distance: number;
}): string | undefined {
  if (input.health <= 6) return 'Storage operation paused: health is critical.';
  if (input.food <= 4) return 'Storage operation paused: hunger is critical.';
  if (input.oxygen < 30) return 'Storage operation paused: oxygen is low.';
  if (input.distance < 0 || input.distance > 8) return 'Container is outside the safe eight-block radius.';
  return undefined;
}
