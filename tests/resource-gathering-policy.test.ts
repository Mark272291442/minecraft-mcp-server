import test from 'ava';
import { GATHERABLE_BLOCKS, getGatherToolNames, countInventoryItem } from '../src/autonomy/resource-gathering-policy.js';

test('common building materials map to expected drops and tools', t => {
  t.is(GATHERABLE_BLOCKS.oak_log.drop, 'oak_log');
  t.is(GATHERABLE_BLOCKS.stone.drop, 'cobblestone');
  t.is(GATHERABLE_BLOCKS.dirt.tool, 'hand');
});

test('tool preference lists strongest supported tool first', t => {
  t.is(getGatherToolNames('axe')[0], 'netherite_axe');
  t.is(getGatherToolNames('pickaxe')[0], 'netherite_pickaxe');
  t.deepEqual(getGatherToolNames('hand'), []);
});

test('inventory count sums matching stacks only', t => {
  t.is(countInventoryItem([{name:'oak_log',count:3},{name:'stone',count:5},{name:'oak_log',count:2}], 'oak_log'), 5);
});
