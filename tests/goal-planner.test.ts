import test from 'ava';
import { createGoalPlan } from '../src/autonomy/goal-planner.js';
import type { AgentWorldSnapshot } from '../src/autonomy/world-observer.js';

function world(overrides: Partial<AgentWorldSnapshot> = {}): AgentWorldSnapshot {
  return {
    capturedAt: 1,
    username: 'TestBot',
    dimension: 'overworld',
    position: { x: 0, y: 64, z: 0 },
    health: 20,
    food: 20,
    oxygen: 300,
    gameMode: 'survival',
    inventory: [],
    nearbyEntities: [],
    hazards: [],
    ...overrides
  };
}

test('creates a multi-step plan for mining iron', t => {
  const plan = createGoalPlan('mine_iron', 'Collect 16 iron ingots', world());
  t.is(plan.status, 'ready');
  t.is(plan.objective, 'Collect 16 iron ingots');
  t.true(plan.steps.length >= 3);
  t.true(plan.steps.some(step => step.id === 'return'));
});

test('blocks non-emergency goals while dead', t => {
  const plan = createGoalPlan('explore', '', world({ health: 0 }));
  t.is(plan.status, 'blocked');
  t.true(plan.blockers.some(blocker => blocker.includes('dead')));
});

test('adds safety actions for critical hunger, oxygen and nearby hostiles', t => {
  const plan = createGoalPlan('build', 'Build a shelter', world({
    food: 4,
    oxygen: 10,
    hazards: ['nearby_hostile']
  }));
  t.is(plan.status, 'ready');
  t.true(plan.safetyActions.length >= 3);
  t.true(plan.safetyActions.some(action => action.includes('hunger')));
  t.true(plan.safetyActions.some(action => action.includes('breathable air')));
});

test('keeps dangerous combat actions explicitly high risk', t => {
  const plan = createGoalPlan('clear_threat', '', world());
  t.is(plan.steps.at(-1)?.risk, 'high');
});

test('build plan includes ordered material, crafting, construction and final audit stages', t => {
  const plan = createGoalPlan('build', 'Build a small house', world());
  t.deepEqual(plan.steps.map(step => step.id), [
    'blueprint', 'materials-audit', 'storage-withdrawal', 'resource-gathering',
    'material-crafting', 'construction', 'final-audit'
  ]);
  t.true(plan.steps.find(step => step.id === 'construction')?.verification.includes('world block state'));
});
