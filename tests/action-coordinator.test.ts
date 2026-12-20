import test from 'ava';
import { BotActionCoordinator } from '../src/autonomy/action-coordinator.js';

test('serializes overlapping bot actions', async t => {
  const coordinator = new BotActionCoordinator();
  const events: string[] = [];
  const action = (name: string) => coordinator.runExclusive(name, async () => {
    events.push(`${name}:start`);
    await new Promise(resolve => setTimeout(resolve, 10));
    events.push(`${name}:end`);
  });
  await Promise.all([action('first'), action('second')]);
  t.deepEqual(events, ['first:start', 'first:end', 'second:start', 'second:end']);
  t.is(coordinator.pendingActions, 0);
});

test('releases the action queue when an action fails', async t => {
  const coordinator = new BotActionCoordinator();
  await t.throwsAsync(() => coordinator.runExclusive('failure', async () => { throw new Error('expected'); }));
  const result = await coordinator.runExclusive('next', async () => 'completed');
  t.is(result, 'completed');
  t.is(coordinator.pendingActions, 0);
});
