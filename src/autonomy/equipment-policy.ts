export const ARMOR_SLOTS = ['head', 'torso', 'legs', 'feet'] as const;
export type ArmorSlot = typeof ARMOR_SLOTS[number];

const MATERIAL_RANK: Record<string, number> = {
  leather: 1, golden: 2, chainmail: 3, iron: 4, diamond: 5, netherite: 6
};

export function getArmorSlot(name: string): ArmorSlot | undefined {
  if (name.endsWith('_helmet') || name === 'turtle_helmet') return 'head';
  if (name.endsWith('_chestplate')) return 'torso';
  if (name.endsWith('_leggings')) return 'legs';
  if (name.endsWith('_boots')) return 'feet';
  return undefined;
}

export function getArmorRank(name: string): number {
  if (name === 'turtle_helmet') return 2;
  return MATERIAL_RANK[name.split('_')[0]] ?? 0;
}

export function shouldReplaceArmor(currentName: string | undefined, candidateName: string): boolean {
  if (!getArmorSlot(candidateName)) return false;
  if (!currentName) return true;
  return getArmorRank(candidateName) > getArmorRank(currentName);
}

export function chooseArmorUpgrades(
  inventory: Array<{ name: string }>,
  equipped: Partial<Record<ArmorSlot, string>>
): Array<{ name: string; slot: ArmorSlot }> {
  const best = new Map<ArmorSlot, { name: string; rank: number }>();
  for (const item of inventory) {
    const slot = getArmorSlot(item.name);
    if (!slot || !shouldReplaceArmor(equipped[slot], item.name)) continue;
    const rank = getArmorRank(item.name);
    const previous = best.get(slot);
    if (!previous || rank > previous.rank) best.set(slot, { name: item.name, rank });
  }
  return [...best.entries()].map(([slot, item]) => ({ name: item.name, slot }));
}

export const TOOL_REPLACEMENT_THRESHOLD = 0.2;
const TOOL_FAMILIES = ['pickaxe', 'axe', 'shovel', 'sword'] as const;
export type ToolFamily = typeof TOOL_FAMILIES[number];

const TOOL_TIER: Record<string, number> = {
  wooden: 1, golden: 2, stone: 3, iron: 4, diamond: 5, netherite: 6
};

export function getToolFamily(name: string): ToolFamily | undefined {
  return TOOL_FAMILIES.find(family => name.endsWith(`_${family}`));
}

export function getToolTier(name: string): number {
  const material = name.split('_')[0];
  return TOOL_TIER[material] ?? 0;
}

export function getRemainingDurability(durabilityUsed: number, maxDurability: number): number | undefined {
  if (!Number.isFinite(durabilityUsed) || !Number.isFinite(maxDurability) || maxDurability <= 0) return undefined;
  return Math.max(0, Math.min(1, (maxDurability - durabilityUsed) / maxDurability));
}

export function shouldReplaceWornTool(input: {
  currentName: string;
  currentRemaining: number | undefined;
  candidateName: string;
  candidateRemaining: number | undefined;
  threshold?: number;
}): boolean {
  const threshold = input.threshold ?? TOOL_REPLACEMENT_THRESHOLD;
  const family = getToolFamily(input.currentName);
  if (!family || getToolFamily(input.candidateName) !== family) return false;
  if (input.currentRemaining === undefined || input.candidateRemaining === undefined) return false;
  if (input.currentRemaining > threshold || input.candidateRemaining <= input.currentRemaining) return false;
  return getToolTier(input.candidateName) >= getToolTier(input.currentName);
}
