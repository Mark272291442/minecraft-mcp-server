export const CROP_MATURITY: Record<string, number> = {
  wheat: 7, carrots: 7, potatoes: 7, beetroots: 3, nether_wart: 3
};
export const CROP_REPLANT_ITEM: Record<string, string> = {
  wheat: 'wheat_seeds', carrots: 'carrot', potatoes: 'potato',
  beetroots: 'beetroot_seeds', nether_wart: 'nether_wart'
};
export function isCropMature(name: string, age: number | undefined): boolean {
  const maturity = CROP_MATURITY[name];
  return maturity !== undefined && age !== undefined && age >= maturity;
}
export function getFarmBlockReason(input: {
  health: number; food: number; oxygen: number; distance: number;
}): string | undefined {
  if (input.health <= 6) return 'Farming paused: health is critical.';
  if (input.food <= 4) return 'Farming paused: hunger is critical.';
  if (input.oxygen < 30) return 'Farming paused: oxygen is low.';
  if (input.distance < 0 || input.distance > 8) return 'Farm plot is outside the safe local work radius.';
  return undefined;
}
