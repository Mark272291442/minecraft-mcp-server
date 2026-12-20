import test from 'ava';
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
