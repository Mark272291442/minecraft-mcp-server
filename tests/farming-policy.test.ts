import test from 'ava';
import { CROP_MATURITY, CROP_REPLANT_ITEM, getFarmBlockReason, isCropMature } from '../src/autonomy/farming-policy.js';

test('defines supported crops and replant items', t => {
  t.is(CROP_REPLANT_ITEM.wheat, 'wheat_seeds');
  t.is(CROP_REPLANT_ITEM.carrots, 'carrot');
  t.is(CROP_REPLANT_ITEM.potatoes, 'potato');
  t.is(CROP_REPLANT_ITEM.beetroots, 'beetroot_seeds');
  t.is(CROP_REPLANT_ITEM.nether_wart, 'nether_wart');
  t.is(Object.keys(CROP_MATURITY).length, 5);
});

test('detects mature crops at the correct age', t => {
  t.true(isCropMature('wheat', 7));
  t.false(isCropMature('wheat', 6));
  t.true(isCropMature('beetroots', 3));
  t.false(isCropMature('beetroots', 2));
  t.false(isCropMature('unknown_crop', 9));
  t.false(isCropMature('wheat', undefined));
});

test('blocks farming in critical survival conditions or outside local radius', t => {
  const safe = { health: 20, food: 20, oxygen: 300, distance: 3 };
  t.is(getFarmBlockReason(safe), undefined);
  t.true(getFarmBlockReason({ ...safe, health: 6 })?.includes('health'));
  t.true(getFarmBlockReason({ ...safe, food: 4 })?.includes('hunger'));
  t.true(getFarmBlockReason({ ...safe, oxygen: 20 })?.includes('oxygen'));
  t.true(getFarmBlockReason({ ...safe, distance: 9 })?.includes('radius'));
});
