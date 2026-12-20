export type FailureKind =
  | 'path_blocked' | 'missing_items' | 'tool_broke' | 'threat_detected'
  | 'low_health' | 'action_timeout' | 'unexpected_result';

export interface RecoveryAdvice {
  retryAllowed: boolean;
  maxAttempts: number;
  actions: string[];
  stopReason?: string;
}

export function adviseRecovery(kind: FailureKind, attempt: number): RecoveryAdvice {
  const retryAllowed = attempt < 2 && kind !== 'low_health' && kind !== 'threat_detected';
  const actions: Record<FailureKind, string[]> = {
    path_blocked: ['Stop the current path; re-observe the area.', 'Choose a reachable waypoint around the obstruction.', 'Do not repeatedly issue the same failed path.'],
    missing_items: ['Re-scan inventory and nearby storage.', 'Gather or craft the missing prerequisite.', 'Update the goal plan with the actual shortage.'],
    tool_broke: ['Stop mining or building.', 'Check remaining tools and materials.', 'Craft or retrieve a replacement before resuming.'],
    threat_detected: ['Cancel the current task.', 'Create distance or reach a protected location.', 'Reassess health, armor, food and hostile positions before any engagement.'],
    low_health: ['Cancel risky actions immediately.', 'Retreat to a safe location and restore health.', 'Resume only after a fresh survival assessment.'],
    action_timeout: ['Check whether the previous action partially completed.', 'Observe current position, inventory and block/entity state.', 'Retry only after confirming the action is safe and idempotent.'],
    unexpected_result: ['Capture a fresh world snapshot.', 'Compare observed state with the expected verification condition.', 'Revise the plan instead of repeating an unverified action.']
  };
  return {
    retryAllowed,
    maxAttempts: 2,
    actions: actions[kind],
    ...(!retryAllowed ? { stopReason: 'Retry budget exhausted or safety condition requires human/agent reassessment.' } : {})
  };
}
