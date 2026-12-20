import test from 'ava';
import { STORAGE_BLOCKS, getStorageBlockReason } from '../src/autonomy/storage-policy.js';

test('allows supported storage blocks only', t => {
  t.true(STORAGE_BLOCKS.has('chest'));
  t.true(STORAGE_BLOCKS.has('trapped_chest'));
  t.true(STORAGE_BLOCKS.has('barrel'));
  t.false(STORAGE_BLOCKS.has('shulker_box'));
  t.false(STORAGE_BLOCKS.has('furnace'));
});

test('permits safe nearby storage operations', t => {
  t.is(getStorageBlockReason({ health: 20, food: 20, oxygen: 300, distance: 4 }), undefined);
});

test('blocks critical survival state and distant containers', t => {
  const safe = { health: 20, food: 20, oxygen: 300, distance: 4 };
  t.true(getStorageBlockReason({ ...safe, health: 6 })?.includes('health'));
  t.true(getStorageBlockReason({ ...safe, food: 4 })?.includes('hunger'));
  t.true(getStorageBlockReason({ ...safe, oxygen: 20 })?.includes('oxygen'));
  t.true(getStorageBlockReason({ ...safe, distance: 9 })?.includes('eight-block'));
});
