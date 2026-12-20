export const ORE_PICKAXE_REQUIREMENTS: Record<string, number> = {
  coal_ore: 0, deepslate_coal_ore: 0,
  copper_ore: 1, deepslate_copper_ore: 1,
  iron_ore: 1, deepslate_iron_ore: 1,
  lapis_ore: 1, deepslate_lapis_ore: 1,
  redstone_ore: 2, deepslate_redstone_ore: 2,
  gold_ore: 2, deepslate_gold_ore: 2,
  diamond_ore: 2, deepslate_diamond_ore: 2,
  emerald_ore: 2, deepslate_emerald_ore: 2,
  ancient_debris: 3
};

export const PICKAXE_NAMES = [
  'wooden_pickaxe', 'stone_pickaxe', 'iron_pickaxe', 'diamond_pickaxe', 'netherite_pickaxe'
] as const;

export function getBestPickaxeName(itemNames: string[]): { name: string; tier: number } | undefined {
  for (let tier = PICKAXE_NAMES.length - 1; tier >= 0; tier--) {
    const name = PICKAXE_NAMES[tier];
    if (itemNames.includes(name)) return { name, tier };
  }
  return undefined;
}

export function getMiningRequirement(resource: string): number | undefined {
  return ORE_PICKAXE_REQUIREMENTS[resource];
}
