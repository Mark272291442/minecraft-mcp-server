import test from 'ava';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WorldMemory } from '../src/autonomy/world-memory.js';

test('world memory persists entries and recalls them by text and category', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'minecraft-agent-memory-'));
  const file = join(directory, 'memory.json');
  try {
    const memory = new WorldMemory(file);
    const saved = await memory.remember({
      category: 'location',
      text: 'Main base beside the river',
      dimension: 'overworld',
      position: { x: 12, y: 64, z: -8 }
    });
    t.is(saved.category, 'location');
    t.is(await memory.count(), 1);
    const matches = await memory.search('RIVER', 'location');
    t.is(matches.length, 1);
    t.is(matches[0].text, 'Main base beside the river');

    const restored = new WorldMemory(file);
    const restoredEntries = await restored.search('main base');
    t.is(restoredEntries.length, 1);
    t.deepEqual(restoredEntries[0].position, { x: 12, y: 64, z: -8 });
    const document = JSON.parse(await readFile(file, 'utf8')) as { version: number };
    t.is(document.version, 2);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('world memory returns an empty result for unmatched searches', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'minecraft-agent-memory-'));
  try {
    const memory = new WorldMemory(join(directory, 'memory.json'));
    await memory.remember({ category: 'note', text: 'Found a village' });
    t.deepEqual(await memory.search('ancient city'), []);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('task snapshots are stored separately from the bounded memory journal', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'minecraft-agent-task-state-'));
  const file = join(directory, 'memory.json');
  try {
    const memory = new WorldMemory(file);
    const state = { taskId: 'persistent-task', status: 'blocked', currentStep: 2 };
    await memory.saveTaskState(state);
    for (let index = 0; index < 125; index += 1) {
      await memory.remember({ category: 'note', text: `journal entry ${index}` });
    }
    const restored = new WorldMemory(file);
    t.deepEqual(await restored.loadTaskState(), state);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
