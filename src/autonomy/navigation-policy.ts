import type { AgentWorldSnapshot } from './world-observer.js';

export const MAX_SAFE_NAVIGATION_DISTANCE = 128;

export function getNavigationBlockReason(world: AgentWorldSnapshot, distance: number): string | undefined {
  if (!Number.isFinite(distance) || distance < 0) return 'Navigation distance must be a finite non-negative number.';
  if (distance > MAX_SAFE_NAVIGATION_DISTANCE) {
    return `Waypoint is ${Math.round(distance)} blocks away; maximum safe leg is ${MAX_SAFE_NAVIGATION_DISTANCE}. Split the journey into shorter legs.`;
  }
  if (world.health <= 6 || world.food <= 6 || world.oxygen < 15) {
    return 'Navigation blocked by critical survival state. Recover health, hunger or oxygen first.';
  }
  if (world.hazards.includes('nearby_hostile')) {
    return 'Navigation blocked: hostile entity detected within observation range. Reassess or retreat before travelling.';
  }
  return undefined;
}
