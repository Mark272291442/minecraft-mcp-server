import test from 'ava';
import { getNavigationBlockReason, MAX_SAFE_NAVIGATION_DISTANCE } from '../src/autonomy/navigation-policy.js';
import type { AgentWorldSnapshot } from '../src/autonomy/world-observer.js';

function world(overrides: Partial<AgentWorldSnapshot> = {}): AgentWorldSnapshot {
  return {
    capturedAt: 1, username: 'TestBot', dimension: 'overworld',
    position: { x: 0, y: 64, z: 0 }, health: 20, food: 20, oxygen: 300,
    gameMode: 'survival', inventory: [], nearbyEntities: [], hazards: [],
    ...overrides
  };
}

test('allows a short route when survival state is safe', t => {
  t.is(getNavigationBlockReason(world(), 64), undefined);
});

test('rejects routes beyond the safe leg distance', t => {
  t.true(getNavigationBlockReason(world(), MAX_SAFE_NAVIGATION_DISTANCE + 1)?.includes('Split the journey'));
});

test('blocks navigation under critical survival conditions', t => {
  t.true(getNavigationBlockReason(world({ health: 6 }), 10)?.includes('critical survival'));
  t.true(getNavigationBlockReason(world({ food: 6 }), 10)?.includes('critical survival'));
  t.true(getNavigationBlockReason(world({ oxygen: 14 }), 10)?.includes('critical survival'));
});

test('blocks travel when nearby hostiles are observed', t => {
  t.true(getNavigationBlockReason(world({ hazards: ['nearby_hostile'] }), 10)?.includes('hostile'));
});

test('rejects invalid distances', t => {
  t.true(getNavigationBlockReason(world(), Number.NaN)?.includes('finite'));
  t.true(getNavigationBlockReason(world(), -1)?.includes('finite'));
});
