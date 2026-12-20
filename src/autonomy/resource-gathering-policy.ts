export const GATHERABLE_BLOCKS: Record<string, { tool: 'axe' | 'pickaxe' | 'hand'; drop: string }> = {
  oak_log: { tool: 'axe', drop: 'oak_log' },
  spruce_log: { tool: 'axe', drop: 'spruce_log' },
  birch_log: { tool: 'axe', drop: 'birch_log' },
  jungle_log: { tool: 'axe', drop: 'jungle_log' },
  acacia_log: { tool: 'axe', drop: 'acacia_log' },
  dark_oak_log: { tool: 'axe', drop: 'dark_oak_log' },
  mangrove_log: { tool: 'axe', drop: 'mangrove_log' },
  cherry_log: { tool: 'axe', drop: 'cherry_log' },
  pale_oak_log: { tool: 'axe', drop: 'pale_oak_log' },
  stone: { tool: 'pickaxe', drop: 'cobblestone' },
  cobblestone: { tool: 'pickaxe', drop: 'cobblestone' },
  andesite: { tool: 'pickaxe', drop: 'andesite' },
  diorite: { tool: 'pickaxe', drop: 'diorite' },
  granite: { tool: 'pickaxe', drop: 'granite' },
  dirt: { tool: 'hand', drop: 'dirt' },
  sand: { tool: 'hand', drop: 'sand' },
  gravel: { tool: 'hand', drop: 'gravel' }
};

export function getGatherToolNames(tool: 'axe' | 'pickaxe' | 'hand'): string[] {
  if (tool === 'axe') return ['netherite_axe','diamond_axe','iron_axe','stone_axe','wooden_axe','golden_axe'];
  if (tool === 'pickaxe') return ['netherite_pickaxe','diamond_pickaxe','iron_pickaxe','stone_pickaxe','wooden_pickaxe','golden_pickaxe'];
  return [];
}

export function countInventoryItem(items: Array<{ name: string; count: number }>, name: string): number {
  return items.filter(item => item.name === name).reduce((sum, item) => sum + item.count, 0);
}
