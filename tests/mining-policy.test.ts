import test from 'ava';
import { getBestPickaxeName, getMiningRequirement } from '../src/autonomy/mining-policy.js';

test('ore requirements reflect minimum pickaxe harvest tiers', t => {
  t.is(getMiningRequirement('coal_ore'), 0);
  t.is(getMiningRequirement('iron_ore'), 1);
  t.is(getMiningRequirement('diamond_ore'), 2);
  t.is(getMiningRequirement('ancient_debris'), 3);
  t.is(getMiningRequirement('unknown_ore'), undefined);
});

test('selects the strongest pickaxe actually present', t => {
  t.deepEqual(getBestPickaxeName(['wooden_pickaxe', 'iron_pickaxe', 'stone_pickaxe']), {
    name: 'iron_pickaxe', tier: 2
  });
});

test('does not invent a pickaxe when inventory has none', t => {
  t.is(getBestPickaxeName(['diamond_sword', 'iron_ingot']), undefined);
});

test('netherite pickaxe ranks above diamond', t => {
  t.deepEqual(getBestPickaxeName(['diamond_pickaxe', 'netherite_pickaxe']), {
    name: 'netherite_pickaxe', tier: 4
  });
});
