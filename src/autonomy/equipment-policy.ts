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
