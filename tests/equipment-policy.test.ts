import test from 'ava';
import {
  getRemainingDurability, getToolFamily, getToolTier, shouldReplaceWornTool
} from '../src/autonomy/equipment-policy.js';

test('calculates bounded remaining durability', t => {
  t.is(getRemainingDurability(80, 100), 0.2);
  t.is(getRemainingDurability(150, 100), 0);
  t.is(getRemainingDurability(-5, 100), 1);
  t.is(getRemainingDurability(1, 0), undefined);
});

test('classifies supported tool families and material tiers', t => {
  t.is(getToolFamily('diamond_pickaxe'), 'pickaxe');
  t.is(getToolFamily('iron_sword'), 'sword');
  t.is(getToolFamily('diamond_helmet'), undefined);
  t.true(getToolTier('netherite_axe') > getToolTier('diamond_axe'));
});

test('replaces only worn tools with fresher same-family equal-or-better-tier tools', t => {
  const base = { currentName: 'diamond_pickaxe', currentRemaining: 0.1, candidateName: 'diamond_pickaxe', candidateRemaining: 0.9 };
  t.true(shouldReplaceWornTool(base));
  t.false(shouldReplaceWornTool({ ...base, currentRemaining: 0.3 }));
  t.false(shouldReplaceWornTool({ ...base, candidateName: 'iron_pickaxe' }));
  t.false(shouldReplaceWornTool({ ...base, candidateName: 'diamond_axe' }));
  t.false(shouldReplaceWornTool({ ...base, candidateRemaining: 0.05 }));
  t.false(shouldReplaceWornTool({ ...base, candidateRemaining: undefined }));
});

import { chooseArmorUpgrades, getArmorRank, getArmorSlot, shouldReplaceArmor } from '../src/autonomy/equipment-policy.js';

test('recognizes armor slots', t => {
  t.is(getArmorSlot('diamond_helmet'), 'head');
  t.is(getArmorSlot('netherite_chestplate'), 'torso');
  t.is(getArmorSlot('iron_leggings'), 'legs');
  t.is(getArmorSlot('leather_boots'), 'feet');
  t.is(getArmorSlot('diamond_sword'), undefined);
});

test('ranks armor materials and never downgrades', t => {
  t.true(getArmorRank('netherite_helmet') > getArmorRank('diamond_helmet'));
  t.true(shouldReplaceArmor(undefined, 'iron_helmet'));
  t.true(shouldReplaceArmor('iron_helmet', 'diamond_helmet'));
  t.false(shouldReplaceArmor('netherite_helmet', 'diamond_helmet'));
  t.false(shouldReplaceArmor('diamond_helmet', 'diamond_helmet'));
});

test('selects the strongest available upgrade per slot', t => {
  const upgrades = chooseArmorUpgrades([
    { name: 'iron_helmet' }, { name: 'diamond_helmet' }, { name: 'iron_boots' },
    { name: 'diamond_sword' }
  ], { head: 'iron_helmet' });
  t.deepEqual(upgrades, [
    { name: 'diamond_helmet', slot: 'head' },
    { name: 'iron_boots', slot: 'feet' }
  ]);
});
