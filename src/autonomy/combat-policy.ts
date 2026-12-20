export const HOSTILE_DANGER: Record<string, number> = {
  zombie: 1, husk: 1, drowned: 2, skeleton: 2, stray: 2, spider: 1,
  cave_spider: 2, creeper: 5, witch: 3, enderman: 3, pillager: 2,
  vindicator: 4, ravager: 5, phantom: 2, blaze: 3, ghast: 5,
  magma_cube: 2, slime: 1, wither_skeleton: 4, piglin_brute: 5,
  warden: 5, breeze: 3
};
export const SAFE_ENGAGEMENT_RANGE = 4;
export const MAX_COMBAT_SWINGS = 5;

export function getHostileDanger(name: string): number {
  return HOSTILE_DANGER[name] ?? 0;
}

export function getCombatBlockReason(input: {
  health: number;
  food: number;
  oxygen: number;
  distance: number;
  targetName: string;
  hasWeapon: boolean;
}): string | undefined {
  const danger = getHostileDanger(input.targetName);
  if (!danger) return 'Target is not on the supported hostile whitelist.';
  if (input.targetName === 'creeper' || input.targetName === 'warden' || input.targetName === 'ravager' || input.targetName === 'ghast') {
    return `Engagement refused for high-risk target: ${input.targetName}. Retreat or use a specialized strategy.`;
  }
  if (input.health <= 10 || input.food <= 8 || input.oxygen < 30) return 'Combat refused: health, hunger or oxygen is too low.';
  if (input.distance > SAFE_ENGAGEMENT_RANGE || input.distance < 0) return 'Target is outside safe melee range; this tool will not chase.';
  if (!input.hasWeapon) return 'No sword or axe available; refusing unarmed combat.';
  return undefined;
}
