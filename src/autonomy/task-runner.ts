import type { AgentWorldSnapshot } from './world-observer.js';
import { createGoalPlan, type GoalKind, type GoalPlan } from './goal-planner.js';
import { WorldMemory } from './world-memory.js';

export interface AgentTaskState {
  taskId: string;
  plan: GoalPlan;
  currentStep: number;
  status: 'active' | 'blocked' | 'completed' | 'cancelled';
  updatedAt: number;
  lastResult?: string;
  blueprintContext?: { blueprintJson: string; anchor: { x: number; y: number; z: number } };
}

export class AgentTaskRunner {
  private current?: AgentTaskState;
  private queue: Promise<void> = Promise.resolve();

  constructor(private readonly memory: WorldMemory) {}

  private async loadCurrent(): Promise<AgentTaskState | undefined> {
    if (this.current) return this.current;
    const persisted = await this.memory.loadTaskState<AgentTaskState>();
    if (persisted && typeof persisted.taskId === 'string' && persisted.plan?.steps) { this.current = persisted; return persisted; }
    const entries = await this.memory.search('agent_task_state:', 'plan', 2000);
    for (const entry of entries) {
      try {
        const raw = entry.text.slice('agent_task_state:'.length);
        const state = JSON.parse(raw) as AgentTaskState;
        if (state && typeof state.taskId === 'string' && state.plan?.steps) {
          this.current = state;
          return state;
        }
      } catch { /* Ignore unrelated or malformed legacy journal entries. */ }
    }
    return undefined;
  }

  private async save(state: AgentTaskState): Promise<void> {
    state.updatedAt = Date.now();
    this.current = state;
    await this.memory.saveTaskState(state);
  }

  async start(goal: GoalKind, objective: string, world: AgentWorldSnapshot, blueprintContext?: AgentTaskState['blueprintContext']): Promise<AgentTaskState> {
    return this.serial(async () => {
      const existing = await this.loadCurrent();
      if (existing?.status === 'active' || existing?.status === 'blocked') {
        throw new Error(`Task ${existing.taskId} is already ${existing.status}; complete, cancel or explicitly resume it first.`);
      }
      const plan = createGoalPlan(goal, objective, world);
      const state: AgentTaskState = {
        taskId: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
        plan,
        currentStep: 0,
        status: plan.status === 'blocked' ? 'blocked' : 'active',
        updatedAt: Date.now(),
        ...(blueprintContext ? { blueprintContext } : {})
      };
      await this.save(state);
      return state;
    });
  }

  async currentTask(): Promise<AgentTaskState | undefined> {
    return this.serial(async () => this.loadCurrent());
  }

  async resume(reason: string, world: AgentWorldSnapshot): Promise<AgentTaskState> {
    return this.serial(async () => {
      const state = await this.loadCurrent();
      if (!state || state.status !== 'blocked') throw new Error('There is no blocked task to resume.');
      if (reason.trim().length < 8) throw new Error('Explain why resuming is safe (at least 8 characters).');
      const unsafe = world.health <= 10 || world.food <= 8 || world.oxygen < 30 || world.hazards.some(hazard => ['critical_health', 'low_health', 'critical_hunger', 'low_hunger', 'low_oxygen', 'nearby_hostile'].includes(hazard));
      if (unsafe) throw new Error('Cannot resume while the current world snapshot contains a critical survival or hostile hazard.');
      state.status = 'active';
      state.lastResult = `Resumed after safety check: ${reason.trim()}`;
      await this.save(state);
      return state;
    });
  }

  async completeStep(stepId: string, evidence: string): Promise<AgentTaskState> {
    return this.serial(async () => {
      const state = await this.loadCurrent();
      if (!state || state.status !== 'active') throw new Error('There is no active task to advance.');
      const expected = state.plan.steps[state.currentStep];
      if (!expected || expected.id !== stepId) {
        throw new Error(`Out-of-order step. Expected ${expected?.id ?? 'no remaining step'}.`);
      }
      if (evidence.trim().length < 8) throw new Error('Provide a meaningful verification result (at least 8 characters).');
      state.lastResult = `Verified step ${stepId}: ${evidence.trim()}`;
      state.currentStep += 1;
      if (state.currentStep >= state.plan.steps.length) state.status = 'completed';
      await this.save(state);
      return state;
    });
  }

  async block(reason: string): Promise<AgentTaskState> {
    return this.serial(async () => {
      const state = await this.loadCurrent();
      if (!state || state.status !== 'active') throw new Error('There is no active task to block.');
      if (!reason.trim()) throw new Error('A block reason is required.');
      state.status = 'blocked';
      state.lastResult = reason.trim();
      await this.save(state);
      return state;
    });
  }

  async cancel(reason: string): Promise<AgentTaskState> {
    return this.serial(async () => {
      const state = await this.loadCurrent();
      if (!state || !['active', 'blocked'].includes(state.status)) throw new Error('There is no active or blocked task to cancel.');
      state.status = 'cancelled';
      state.lastResult = reason.trim() || 'Cancelled by request.';
      await this.save(state);
      return state;
    });
  }

  private async serial<T>(operation: () => Promise<T>): Promise<T> {
    let release!: () => void;
    const previous = this.queue;
    this.queue = new Promise<void>(resolve => { release = resolve; });
    await previous;
    try { return await operation(); } finally { release(); }
  }
}
