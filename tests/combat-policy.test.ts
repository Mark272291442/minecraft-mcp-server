import test from 'ava';
import { getCombatBlockReason, getHostileDanger, MAX_COMBAT_SWINGS, SAFE_ENGAGEMENT_RANGE } from '../src/autonomy/combat-policy.js';

const safe = {
  health: 20, food: 20, oxygen: 300, distance: 2.5,
  targetName: 'zombie', hasWeapon: true
};

test('classifies supported hostile threats', t => {
  t.true(getHostileDanger('zombie') > 0);
  t.true(getHostileDanger('creeper') > getHostileDanger('zombie'));
  t.is(getHostileDanger('cow'), 0);
});

test('allows a nearby low-risk target under safe conditions', t => {
  t.is(getCombatBlockReason(safe), undefined);
});

test('refuses high-risk explosive and boss-like targets', t => {
  t.true(getCombatBlockReason({ ...safe, targetName: 'creeper' })?.includes('high-risk'));
  t.true(getCombatBlockReason({ ...safe, targetName: 'warden' })?.includes('high-risk'));
  t.true(getCombatBlockReason({ ...safe, targetName: 'ravager' })?.includes('high-risk'));
});

test('refuses poor survival state, distant targets and unarmed combat', t => {
  t.true(getCombatBlockReason({ ...safe, health: 10 })?.includes('too low'));
  t.true(getCombatBlockReason({ ...safe, food: 8 })?.includes('too low'));
  t.true(getCombatBlockReason({ ...safe, oxygen: 29 })?.includes('too low'));
  t.true(getCombatBlockReason({ ...safe, distance: SAFE_ENGAGEMENT_RANGE + 1 })?.includes('will not chase'));
  t.true(getCombatBlockReason({ ...safe, hasWeapon: false })?.includes('unarmed'));
});

test('keeps combat requests bounded', t => {
  t.is(MAX_COMBAT_SWINGS, 5);
});
