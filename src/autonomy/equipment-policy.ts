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
  const material = name.split('_')[0];
  return MATERIAL_RANK[material] ?? 0;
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
