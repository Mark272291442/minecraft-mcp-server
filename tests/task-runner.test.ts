import test from 'ava';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AgentTaskRunner } from '../src/autonomy/task-runner.js';
import { WorldMemory } from '../src/autonomy/world-memory.js';
import type { AgentWorldSnapshot } from '../src/autonomy/world-observer.js';

function snapshot(): AgentWorldSnapshot {
  return {
    capturedAt: 1, username: 'TestBot', dimension: 'overworld',
    position: { x: 0, y: 64, z: 0 }, health: 20, food: 20, oxygen: 300,
    gameMode: 'survival', inventory: [], nearbyEntities: [], hazards: []
  };
}

test('persists task state and resumes after runner recreation', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'mc-agent-task-'));
  const file = join(dir, 'memory.json');
  try {
    const first = new AgentTaskRunner(new WorldMemory(file));
    const started = await first.start('gather_wood', 'Gather 16 logs', snapshot());
    t.is(started.status, 'active');
    const resumed = await new AgentTaskRunner(new WorldMemory(file)).currentTask();
    t.is(resumed?.taskId, started.taskId);
    t.is(resumed?.currentStep, 0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('requires steps to be completed in order with meaningful evidence', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'mc-agent-task-'));
  try {
    const runner = new AgentTaskRunner(new WorldMemory(join(dir, 'memory.json')));
    const state = await runner.start('gather_wood', '', snapshot());
    await t.throwsAsync(() => runner.completeStep('harvest-logs', 'Collected logs'));
    await t.throwsAsync(() => runner.completeStep(state.plan.steps[0]!.id, 'ok'));
    const next = await runner.completeStep(state.plan.steps[0]!.id, 'Located oak trees near base');
    t.is(next.currentStep, 1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('does not allow two active tasks at once', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'mc-agent-task-'));
  try {
    const runner = new AgentTaskRunner(new WorldMemory(join(dir, 'memory.json')));
    await runner.start('explore', '', snapshot());
    await t.throwsAsync(() => runner.start('farm', '', snapshot()), { message: /already active/ });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('persists blueprint JSON and anchor when a construction task is resumed', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'mc-agent-blueprint-'));
  const file = join(dir, 'memory.json');
  const blueprintContext = {
    blueprintJson: JSON.stringify({ blocks: [{ x: 0, y: 0, z: 0, block: 'oak_planks' }] }),
    anchor: { x: 12, y: 64, z: -4 }
  };
  try {
    const started = await new AgentTaskRunner(new WorldMemory(file))
      .start('build', 'Build a small platform', snapshot(), blueprintContext);
    const resumed = await new AgentTaskRunner(new WorldMemory(file)).currentTask();
    t.deepEqual(resumed?.blueprintContext, blueprintContext);
    t.is(resumed?.taskId, started.taskId);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('blocked tasks can be explicitly resumed after hazards clear', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'mc-agent-task-resume-'));
  try {
    const runner = new AgentTaskRunner(new WorldMemory(join(dir, 'memory.json')));
    const started = await runner.start('explore', '', snapshot());
    await runner.block('Missing a safe route around the ravine');
    await t.throwsAsync(() => runner.resume('short', snapshot()), { message: /at least 8 characters/ });
    const resumed = await runner.resume('The route was inspected and is now clear', snapshot());
    t.is(resumed.taskId, started.taskId);
    t.is(resumed.status, 'active');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('blocked tasks refuse resume while a nearby hostile remains', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'mc-agent-task-unsafe-resume-'));
  try {
    const runner = new AgentTaskRunner(new WorldMemory(join(dir, 'memory.json')));
    await runner.start('explore', '', snapshot());
    await runner.block('A hostile interrupted the route');
    await t.throwsAsync(() => runner.resume('The route was inspected and should be safe', {
      ...snapshot(), hazards: ['nearby_hostile']
    }), { message: /critical survival or hostile hazard/ });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
