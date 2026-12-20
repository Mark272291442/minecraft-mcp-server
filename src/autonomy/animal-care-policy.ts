export const BREEDING_FOOD: Record<string, string[]> = {
  cow: ['wheat'], sheep: ['wheat'], goat: ['wheat'],
  pig: ['carrot', 'potato', 'beetroot'],
  chicken: ['wheat_seeds', 'melon_seeds', 'pumpkin_seeds', 'beetroot_seeds'],
  rabbit: ['carrot', 'golden_carrot', 'dandelion'],
  llama: ['hay_block'], mooshroom: ['wheat']
};
export function getBreedingFood(animal: string): string[] {
  return BREEDING_FOOD[animal] ?? [];
}
export function getAnimalCareBlockReason(input: {
  health: number; food: number; oxygen: number; distance: number;
}): string | undefined {
  if (input.health <= 6) return 'Animal care paused: health is critical.';
  if (input.food <= 4) return 'Animal care paused: hunger is critical.';
  if (input.oxygen < 30) return 'Animal care paused: oxygen is low.';
  if (input.distance < 0 || input.distance > 6) return 'Animal is outside the safe six-block radius.';
  return undefined;
}
