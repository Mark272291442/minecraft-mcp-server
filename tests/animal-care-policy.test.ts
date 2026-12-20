import test from 'ava';
import { BREEDING_FOOD, getAnimalCareBlockReason, getBreedingFood } from '../src/autonomy/animal-care-policy.js';

test('maps supported animals to breeding foods', t => {
  t.true(getBreedingFood('cow').includes('wheat'));
  t.true(getBreedingFood('pig').includes('carrot'));
  t.true(getBreedingFood('chicken').includes('wheat_seeds'));
  t.true(getBreedingFood('rabbit').includes('dandelion'));
  t.deepEqual(getBreedingFood('unknown_animal'), []);
  t.is(Object.keys(BREEDING_FOOD).length, 8);
});

test('allows safe nearby animal care', t => {
  t.is(getAnimalCareBlockReason({ health: 20, food: 20, oxygen: 300, distance: 3 }), undefined);
});

test('blocks animal care under unsafe conditions or outside radius', t => {
  const safe = { health: 20, food: 20, oxygen: 300, distance: 3 };
  t.true(getAnimalCareBlockReason({ ...safe, health: 6 })?.includes('health'));
  t.true(getAnimalCareBlockReason({ ...safe, food: 4 })?.includes('hunger'));
  t.true(getAnimalCareBlockReason({ ...safe, oxygen: 20 })?.includes('oxygen'));
  t.true(getAnimalCareBlockReason({ ...safe, distance: 7 })?.includes('six-block'));
});
