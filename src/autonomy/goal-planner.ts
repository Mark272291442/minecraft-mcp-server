import type { AgentWorldSnapshot } from './world-observer.js';

export type GoalKind =
  | 'survive' | 'gather_wood' | 'mine_iron' | 'mine_diamonds'
  | 'progress_netherite' | 'explore' | 'farm' | 'build' | 'organize_storage' | 'clear_threat';

export interface GoalStep {
  id: string;
  title: string;
  rationale: string;
  verification: string;
  risk: 'low' | 'medium' | 'high';
}

export interface GoalPlan {
  goal: GoalKind;
  objective: string;
  createdAt: number;
  status: 'ready' | 'blocked';
  blockers: string[];
  safetyActions: string[];
  steps: GoalStep[];
}

const STEP: Record<GoalKind, GoalStep[]> = {
  survive: [
    { id: 'assess', title: 'Assess health, hunger, oxygen and nearby threats', rationale: 'Establish immediate survival state.', verification: 'A fresh world snapshot has no unhandled critical hazard.', risk: 'low' },
    { id: 'secure-food', title: 'Secure and consume safe food if required', rationale: 'Restore hunger before risky travel or mining.', verification: 'Food level is above 14 or no safe food source is available.', risk: 'low' },
    { id: 'shelter', title: 'Move to a defensible, lit shelter when threatened', rationale: 'Reduce exposure to hostile mobs and environmental hazards.', verification: 'No hostile entity is within immediate engagement range.', risk: 'medium' },
    { id: 'recover', title: 'Recover health and reassess', rationale: 'Avoid resuming risky objectives at critical health.', verification: 'Health and hunger are stable.', risk: 'low' }
  ],
  gather_wood: [
    { id: 'locate-trees', title: 'Locate nearby trees and check for threats', rationale: 'Choose a safe source of logs.', verification: 'A reachable tree is identified.', risk: 'low' },
    { id: 'harvest-logs', title: 'Harvest a small batch of logs', rationale: 'Keep the initial resource operation bounded.', verification: 'Inventory contains the requested log target.', risk: 'low' },
    { id: 'craft-basics', title: 'Craft planks, crafting table and wooden tools as needed', rationale: 'Unlock basic progression.', verification: 'Required basic tools are present.', risk: 'low' }
  ],
  mine_iron: [
    { id: 'prepare', title: 'Prepare pickaxe, torches, food and safe blocks', rationale: 'Prevent avoidable cave and hunger deaths.', verification: 'Required equipment and supplies are present.', risk: 'low' },
    { id: 'choose-route', title: 'Choose a safe iron-bearing cave or mining level', rationale: 'Prefer known safe routes and avoid unsupported blind digging.', verification: 'A route and return path are identified.', risk: 'medium' },
    { id: 'mine-iron', title: 'Mine exposed iron ore and smelt it', rationale: 'Collect usable iron with a bounded target.', verification: 'Target iron ingot count is reached or route becomes unsafe.', risk: 'medium' },
    { id: 'return', title: 'Return to the remembered safe location', rationale: 'Preserve collected resources.', verification: 'Bot reaches the recorded base or staging point.', risk: 'medium' }
  ],
  mine_diamonds: [
    { id: 'prepare', title: 'Verify iron-or-better pickaxe, food, torches and spare blocks', rationale: 'Diamond ore requires an appropriate pickaxe and a safe expedition kit.', verification: 'Equipment and supplies pass the preparation check.', risk: 'low' },
    { id: 'select-depth', title: 'Select a current-version diamond mining route', rationale: 'Use version-aware depth guidance and known cave data.', verification: 'Target depth and return route are recorded.', risk: 'medium' },
    { id: 'mine', title: 'Mine exposed diamond ore with lava checks', rationale: 'Avoid digging directly into hazards.', verification: 'Collected diamond count is recorded.', risk: 'high' },
    { id: 'return', title: 'Return and store valuables', rationale: 'Reduce loss risk after a successful expedition.', verification: 'Valuables are stored at the remembered base.', risk: 'medium' }
  ],
  progress_netherite: [
    { id: 'diamond-kit', title: 'Acquire diamond tools and armor', rationale: 'Netherite progression depends on diamond equipment.', verification: 'Required diamond items are available.', risk: 'medium' },
    { id: 'nether', title: 'Prepare fire resistance, food, blocks and a Nether return route', rationale: 'Nether travel has high environmental risk.', verification: 'Supplies and portal coordinates are recorded.', risk: 'high' },
    { id: 'ancient-debris', title: 'Locate and mine ancient debris safely', rationale: 'Collect debris without uncontrolled explosions or lava exposure.', verification: 'Required debris count is reached.', risk: 'high' },
    { id: 'upgrade', title: 'Smelt debris and complete smithing-table upgrades', rationale: 'Convert debris into netherite ingots and upgrade eligible gear.', verification: 'Target gear is upgraded.', risk: 'medium' }
  ],
  explore: [
    { id: 'prepare', title: 'Prepare food, bed, tools and a return marker', rationale: 'Exploration should have a safe fallback.', verification: 'Supplies and home coordinates are recorded.', risk: 'low' },
    { id: 'survey', title: 'Survey nearby terrain and identify biome changes', rationale: 'Collect useful map and biome knowledge.', verification: 'New biome or landmark observations are recorded.', risk: 'medium' },
    { id: 'return', title: 'Return before supplies or safety margins become critical', rationale: 'Prevent an exploration trip becoming a recovery event.', verification: 'Bot returns to a known safe location.', risk: 'medium' }
  ],
  farm: [
    { id: 'site', title: 'Select a protected, water-accessible farm site', rationale: 'Keep crops close to a safe base.', verification: 'Farm area and water source are identified.', risk: 'low' },
    { id: 'plant', title: 'Prepare farmland and plant available crop seeds', rationale: 'Start a renewable food supply.', verification: 'Planted crop count is recorded.', risk: 'low' },
    { id: 'maintain', title: 'Harvest mature crops and replant', rationale: 'Maintain renewable production.', verification: 'Harvested items are stored and farmland replanted.', risk: 'low' }
  ],
  build: [
    { id: 'blueprint', title: 'Validate the saved blueprint and anchor', rationale: 'Use preview-blueprint before changing the world; reject invalid coordinates, unknown blocks and occupied targets.', verification: 'Preview reports a valid placement list and every target is understood.', risk: 'low' },
    { id: 'materials-audit', title: 'Audit inventory and nearby storage', rationale: 'Use plan-blueprint-materials to calculate exact material availability and shortages.', verification: 'A per-block inventory, storage and shortage report is recorded.', risk: 'low' },
    { id: 'storage-withdrawal', title: 'Withdraw available materials from nearby storage', rationale: 'Use withdraw-blueprint-materials only for exact required items and within its bounded item limit.', verification: 'Inventory is rechecked and remaining shortages are recorded.', risk: 'medium' },
    { id: 'resource-gathering', title: 'Gather supported common raw materials', rationale: 'Use gather-nearby-materials only for supported exposed blocks; do not substitute an unverified drop or enter unsafe terrain.', verification: 'Observed inventory gains are compared with the remaining material list.', risk: 'medium' },
    { id: 'material-crafting', title: 'Craft directly craftable required blocks', rationale: 'Use craft-blueprint-materials with current inventory and a bounded operation count.', verification: 'Inventory is rechecked and any uncraftable or missing ingredients are reported.', risk: 'medium' },
    { id: 'construction', title: 'Build the next supported blueprint section', rationale: 'Use build-blueprint-section in batches of at most 16; never overwrite occupied blocks.', verification: 'Every attempted placement is checked against the resulting world block state.', risk: 'medium' },
    { id: 'final-audit', title: 'Reconcile the completed structure against the blueprint', rationale: 'Re-run preview and inspect any skipped or mismatched coordinates before declaring completion.', verification: 'All blueprint coordinates are present with the requested block types, or explicit exceptions are documented.', risk: 'low' }
  ],
  organize_storage: [
    { id: 'scan', title: 'Inspect nearby chests and inventory', rationale: 'Build an inventory of available storage.', verification: 'Container contents and locations are recorded.', risk: 'low' },
    { id: 'classify', title: 'Classify items into resource categories', rationale: 'Use stable categories for retrieval.', verification: 'Every movable item has a destination category.', risk: 'low' },
    { id: 'sort', title: 'Move items in verified batches', rationale: 'Avoid losing items during interrupted transfers.', verification: 'Post-transfer inventory matches the expected result.', risk: 'medium' }
  ],
  clear_threat: [
    { id: 'assess', title: 'Identify hostile entities and escape routes', rationale: 'Do not engage unknown threats blindly.', verification: 'Threat type, distance and escape path are known.', risk: 'low' },
    { id: 'prepare', title: 'Check health, armor, weapon and food', rationale: 'Avoid combat when under-equipped.', verification: 'Combat readiness is acceptable or retreat is selected.', risk: 'medium' },
    { id: 'engage-or-retreat', title: 'Engage one threat at a time or retreat to safety', rationale: 'Limit simultaneous threats and exposure.', verification: 'Threat is no longer an immediate danger.', risk: 'high' }
  ]
};

export function createGoalPlan(goal: GoalKind, objective: string, world: AgentWorldSnapshot): GoalPlan {
  const safetyActions: string[] = [];
  const blockers: string[] = [];
  if (world.health <= 6) safetyActions.push('Pause the requested goal; retreat and recover health before any risky action.');
  if (world.food <= 6) safetyActions.push('Restore hunger before travel, mining or combat.');
  if (world.oxygen < 15) safetyActions.push('Surface or reach breathable air immediately.');
  if (world.hazards.includes('nearby_hostile')) safetyActions.push('Reassess nearby hostile entities before gathering, building or mining.');
  if (world.health <= 0) blockers.push('Bot is dead or awaiting respawn; recover and inspect the death location first.');
  if (world.oxygen < 5) blockers.push('Critical oxygen level; non-emergency objectives are blocked.');
  const steps = STEP[goal].map(step => ({ ...step }));
  return {
    goal,
    objective: objective.trim() || goal.replaceAll('_', ' '),
    createdAt: Date.now(),
    status: blockers.length ? 'blocked' : 'ready',
    blockers,
    safetyActions,
    steps
  };
}
