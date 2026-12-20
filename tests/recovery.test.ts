import test from 'ava';
import { adviseRecovery } from '../src/autonomy/recovery.js';

test('allows only bounded retries for a blocked path', t => {
  t.true(adviseRecovery('path_blocked', 1).retryAllowed);
  t.false(adviseRecovery('path_blocked', 2).retryAllowed);
});

test('never retries when low health or a hostile threat is reported', t => {
  t.false(adviseRecovery('low_health', 1).retryAllowed);
  t.false(adviseRecovery('threat_detected', 1).retryAllowed);
});

test('timeout recovery requires observing partial completion before retry', t => {
  const advice = adviseRecovery('action_timeout', 1);
  t.true(advice.actions.some(action => action.includes('partially completed')));
});
