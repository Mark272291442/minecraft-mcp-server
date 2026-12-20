import test from 'ava';
import { validateBlueprintJson, getBlueprintSafetyReason, calculateBlueprintMaterialNeeds } from '../src/autonomy/blueprint-policy.js';

test('accepts a small relative-coordinate blueprint', t => {
  const result = validateBlueprintJson(JSON.stringify({ blocks: [
    { x: 0, y: 0, z: 0, block: 'oak_planks' },
    { x: 1, y: 0, z: 0, block: 'glass' }
  ] }));
  t.is(result.errors.length, 0);
  t.is(result.placements.length, 2);
  t.is(result.placements[1].block, 'glass');
});

test('rejects malformed, duplicate and out-of-bounds blueprint entries', t => {
  t.true(validateBlueprintJson('{').errors.length > 0);
  t.true(validateBlueprintJson(JSON.stringify({ blocks: [
    { x: 0, y: 0, z: 0, block: 'stone' },
    { x: 0, y: 0, z: 0, block: 'dirt' }
  ] })).errors.some(error => error.includes('Duplicate')));
  t.true(validateBlueprintJson(JSON.stringify({ blocks: [
    { x: 17, y: 0, z: 0, block: 'stone' }
  ] })).errors.some(error => error.includes('bounds')));
});

test('rejects excessive and invalid block definitions', t => {
  const tooMany = Array.from({ length: 65 }, (_,x) => ({ x: x % 16, y: Math.floor(x/16), z: 0, block: 'stone' }));
  t.true(validateBlueprintJson(JSON.stringify({ blocks: tooMany })).errors.some(error => error.includes('64-block')));
  t.true(validateBlueprintJson(JSON.stringify({ blocks: [{ x: 0, y: 0, z: 0, block: 'stone;run' }] })).errors.length > 0);
});

test('enforces building survival and work-radius gates', t => {
  const safe = { health: 20, food: 20, oxygen: 300, distance: 4 };
  t.is(getBlueprintSafetyReason(safe), undefined);
  t.true(getBlueprintSafetyReason({ ...safe, health: 10 })?.includes('health'));
  t.true(getBlueprintSafetyReason({ ...safe, food: 8 })?.includes('hunger'));
  t.true(getBlueprintSafetyReason({ ...safe, oxygen: 20 })?.includes('oxygen'));
  t.true(getBlueprintSafetyReason({ ...safe, distance: 9 })?.includes('eight-block'));
});

test('calculates blueprint shortages across inventory and nearby storage', t => {
  const result = calculateBlueprintMaterialNeeds(
    { oak_planks: 32, glass: 12, stone: 8 },
    { oak_planks: 10, glass: 4 },
    { oak_planks: 8, glass: 10, stone: 2 }
  );
  t.deepEqual(result, [
    { block: 'oak_planks', required: 32, inInventory: 10, inNearbyStorage: 8, combinedAvailable: 18, shortage: 14, storageTransferNeeded: 8 },
    { block: 'glass', required: 12, inInventory: 4, inNearbyStorage: 10, combinedAvailable: 14, shortage: 0, storageTransferNeeded: 8 },
    { block: 'stone', required: 8, inInventory: 0, inNearbyStorage: 2, combinedAvailable: 2, shortage: 6, storageTransferNeeded: 2 }
  ]);
});
