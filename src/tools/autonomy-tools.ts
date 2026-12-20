import { z } from 'zod';
import { Vec3 } from 'vec3';
import type { Bot } from 'mineflayer';
import { ToolFactory } from '../tool-factory.js';
import { WorldMemory, type MemoryCategory } from '../autonomy/world-memory.js';
import { observeWorld } from '../autonomy/world-observer.js';
import { SurvivalGuard } from '../autonomy/survival-guard.js';
import { createGoalPlan, type GoalKind } from '../autonomy/goal-planner.js';
import { adviseRecovery, type FailureKind } from '../autonomy/recovery.js';
import { AgentTaskRunner } from '../autonomy/task-runner.js';
import { BotActionCoordinator } from '../autonomy/action-coordinator.js';
import { validateBlueprintJson } from '../autonomy/blueprint-policy.js';

const categories = ['location', 'resource', 'threat', 'death', 'structure', 'biome', 'plan', 'note'] as const;

export function registerAutonomyTools(
  factory: ToolFactory,
  getBot: () => Bot,
  memory: WorldMemory,
  actionCoordinator: BotActionCoordinator = new BotActionCoordinator()
): void {
  const survivalGuard = new SurvivalGuard(getBot, memory, actionCoordinator);
  const taskRunner = new AgentTaskRunner(memory);



  factory.registerTool(
    'start-blueprint-construction',
    'Start a persistent, resumable staged construction workflow. Validates and saves the bounded JSON blueprint and anchor in the task journal. The connected AI host must execute the named Minecraft tools in order and report independently checked evidence; this tool does not itself build.',
    {
      blueprintJson: z.string().min(2).max(16000),
      anchorX: z.number().int(),
      anchorY: z.number().int(),
      anchorZ: z.number().int(),
      objective: z.string().max(500).optional().default('Construct the supplied blueprint safely.')
    },
    async ({ blueprintJson, anchorX, anchorY, anchorZ, objective }) => {
      const validation = validateBlueprintJson(blueprintJson);
      if (validation.errors.length) {
        return factory.createErrorResponse(validation.errors.join(' '));
      }
      const state = await taskRunner.start(
        'build',
        objective,
        observeWorld(getBot()),
        { blueprintJson, anchor: { x: anchorX, y: anchorY, z: anchorZ } }
      );
      return factory.createResponse(JSON.stringify({
        ...state,
        workflowInstructions: [
          'Run preview-blueprint with the saved blueprint and anchor before changing the world.',
          'Run plan-blueprint-materials, then withdraw-blueprint-materials if useful.',
          'Gather only supported safe materials, then run craft-blueprint-materials.',
          'Use build-blueprint-section in batches no larger than 16; pass the current startIndex.',
          'Verify every stage independently before calling complete-agent-task-step with the exact current step ID.',
          'If a stage becomes unsafe or cannot proceed, block-agent-task; do not claim completion from tool invocation alone.'
        ],
        executionBoundary: 'This MCP tool creates the durable workflow and saves its blueprint context. The connected AI host still invokes the stage tools; reported evidence remains a host assertion.'
      }, null, 2));
    }
  );

  factory.registerTool(
    'start-agent-task',
    'Start a persistent multi-step task. This creates a resumable task ledger; the connected AI host must execute each step with Minecraft tools and report verified outcomes.',
    {
      goal: z.enum(['survive', 'gather_wood', 'mine_iron', 'mine_diamonds', 'progress_netherite', 'explore', 'farm', 'build', 'organize_storage', 'clear_threat']),
      objective: z.string().max(500).optional().default('')
    },
    async ({ goal, objective }) => {
      const state = await taskRunner.start(goal as GoalKind, objective, observeWorld(getBot()));
      return factory.createResponse(JSON.stringify(state, null, 2));
    }
  );

  factory.registerTool(
    'resume-agent-task',
    'Resume the existing blocked task after checking the current world snapshot. Refuses resumption during critical health, hunger, oxygen or nearby-hostile hazards.',
    { reason: z.string().min(8).max(1000) },
    async ({ reason }) => {
      const snapshot = observeWorld(getBot());
      const state = await taskRunner.resume(reason, snapshot);
      return factory.createResponse(JSON.stringify({ ...state, safetySnapshot: snapshot }, null, 2));
    }
  );

  factory.registerTool(
    'get-agent-task',
    'Read the latest persistent task state, current step and remaining work. Use after reconnecting to resume the task.',
    {},
    async () => {
      const state = await taskRunner.currentTask();
      return factory.createResponse(state ? JSON.stringify(state, null, 2) : 'No task has been created yet.');
    }
  );

  factory.registerTool(
    'complete-agent-task-step',
    'Advance the current task step only after the server checks a concrete live-world predicate. This verifies the selected inventory, block, position or survival-state observation; the connected AI host must choose a predicate relevant to the current step.',
    {
      stepId: z.string().min(1).max(100),
      verification: z.discriminatedUnion('kind', [
        z.object({ kind: z.literal('inventory_item'), itemName: z.string().min(1).max(100), minCount: z.number().int().min(1).max(2304) }),
        z.object({ kind: z.literal('block_state'), x: z.number().int(), y: z.number().int(), z: z.number().int(), blockName: z.string().min(1).max(100) }),
        z.object({ kind: z.literal('position'), x: z.number().finite(), y: z.number().finite(), z: z.number().finite(), radius: z.number().finite().min(0.1).max(16) }),
        z.object({ kind: z.literal('survival_state'), minHealth: z.number().min(1).max(20).optional(), minFood: z.number().min(1).max(20).optional() })
      ]).refine(value => value.kind !== 'survival_state' || value.minHealth !== undefined || value.minFood !== undefined, 'At least one survival threshold is required.').refine(value => value.kind !== 'survival_state' || value.minHealth !== undefined || value.minFood !== undefined, 'At least one survival threshold is required.')
    },
    async ({ stepId, verification }) => {
      const bot = getBot();
      let evidence = '';
      if (verification.kind === 'inventory_item') {
        const count = bot.inventory.items().filter(item => item.name === verification.itemName)
          .reduce((sum, item) => sum + item.count, 0);
        if (count < verification.minCount) return factory.createErrorResponse(`Server verification failed: found ${count} ${verification.itemName}; required at least ${verification.minCount}.`);
        evidence = `Server observed ${count} ${verification.itemName} in inventory (minimum ${verification.minCount}).`;
      } else if (verification.kind === 'block_state') {
        const block = bot.blockAt(new Vec3(verification.x, verification.y, verification.z));
        if (!block || block.name !== verification.blockName) return factory.createErrorResponse(`Server verification failed: expected ${verification.blockName} at (${verification.x}, ${verification.y}, ${verification.z}); observed ${block?.name ?? 'unknown'}.`);
        evidence = `Server observed ${block.name} at (${verification.x}, ${verification.y}, ${verification.z}).`;
      } else if (verification.kind === 'position') {
        const distance = bot.entity.position.distanceTo(new Vec3(verification.x, verification.y, verification.z));
        if (distance > verification.radius) return factory.createErrorResponse(`Server verification failed: distance ${distance.toFixed(2)} exceeds radius ${verification.radius}.`);
        evidence = `Server observed bot within ${distance.toFixed(2)} blocks of target position.`;
      } else {
        const minHealth = verification.minHealth ?? 0;
        const minFood = verification.minFood ?? 0;
        if (bot.health < minHealth || bot.food < minFood) return factory.createErrorResponse(`Server verification failed: health ${bot.health}/${minHealth}, food ${bot.food}/${minFood}.`);
        evidence = `Server observed health ${bot.health}/20 and food ${bot.food}/20.`;
      }
      const state = await taskRunner.completeStep(stepId, evidence);
      return factory.createResponse(JSON.stringify({ ...state, serverVerification: verification }, null, 2));
    }
  );

  factory.registerTool(
    'block-agent-task',
    'Mark the active task blocked when a prerequisite, hazard or failed action prevents safe progress.',
    { reason: z.string().min(1).max(1000) },
    async ({ reason }) => factory.createResponse(JSON.stringify(await taskRunner.block(reason), null, 2))
  );

  factory.registerTool(
    'cancel-agent-task',
    'Cancel the active or blocked task without deleting its persistent history.',
    { reason: z.string().max(1000).optional().default('Cancelled by request.') },
    async ({ reason }) => factory.createResponse(JSON.stringify(await taskRunner.cancel(reason), null, 2))
  );

  factory.registerTool(
    'report-agent-action-failure',
    'Report a failed autonomous action and receive bounded recovery guidance. The tool records the failure in persistent world memory; it never blindly repeats the failed action.',
    {
      action: z.string().min(1).max(200),
      failure: z.enum(['path_blocked', 'missing_items', 'tool_broke', 'threat_detected', 'low_health', 'action_timeout', 'unexpected_result']),
      attempt: z.number().int().min(1).max(10).optional().default(1),
      details: z.string().max(1000).optional().default('')
    },
    async ({ action, failure, attempt, details }) => {
      const bot = getBot();
      const advice = adviseRecovery(failure as FailureKind, attempt);
      const p = bot.entity.position;
      await memory.remember({
        category: 'plan',
        text: JSON.stringify({ type: 'action_failure', action, failure, attempt, details, advice }),
        dimension: bot.game.dimension,
        position: { x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) }
      });
      return factory.createResponse(JSON.stringify({ action, failure, ...advice }, null, 2));
    }
  );

  factory.registerTool(
    'create-agent-goal-plan',
    'Create a safety-aware multi-step plan for a supported Minecraft objective. This tool plans and records steps; it does not autonomously execute them. The connected AI host should execute each step with existing Minecraft tools and verify the stated condition before proceeding.',
    {
      goal: z.enum(['survive', 'gather_wood', 'mine_iron', 'mine_diamonds', 'progress_netherite', 'explore', 'farm', 'build', 'organize_storage', 'clear_threat']),
      objective: z.string().max(500).optional().default('')
    },
    async ({ goal, objective }) => {
      const snapshot = observeWorld(getBot());
      const plan = createGoalPlan(goal as GoalKind, objective, snapshot);
      await memory.remember({
        category: 'plan',
        text: JSON.stringify(plan),
        dimension: snapshot.dimension,
        position: snapshot.position
      });
      return factory.createResponse(JSON.stringify(plan, null, 2));
    }
  );

  factory.registerTool(
    'start-survival-guard',
    'Start the conservative local survival watchdog. It automatically eats known safe food when hunger is 14 or lower and journals death/recovery observations. It does not fight or move.',
    {},
    async () => factory.createResponse(JSON.stringify(survivalGuard.start()))
  );

  factory.registerTool(
    'stop-survival-guard',
    'Stop the local survival watchdog.',
    {},
    async () => factory.createResponse(JSON.stringify(survivalGuard.stop()))
  );

  factory.registerTool(
    'get-survival-guard-status',
    'Read whether the survival watchdog is running and its last action.',
    {},
    async () => factory.createResponse(JSON.stringify(survivalGuard.getStatus()))
  );

  factory.registerTool(
    'get-agent-world-state',
    'Get a structured survival snapshot: health, hunger, oxygen, inventory, nearby entities and hazards.',
    {},
    async () => {
      const snapshot = observeWorld(getBot());
      return factory.createResponse(JSON.stringify(snapshot, null, 2));
    }
  );

  factory.registerTool(
    'remember-world-fact',
    'Persist a fact about this Minecraft world for future sessions, such as a base, resource cache, death location, discovered biome or plan.',
    {
      category: z.enum(categories).default('note'),
      text: z.string().min(1).max(2000),
      x: z.number().finite().optional(),
      y: z.number().finite().optional(),
      z: z.number().finite().optional()
    },
    async ({ category, text, x, y, z }) => {
      const bot = getBot();
      const position = x !== undefined && y !== undefined && z !== undefined
        ? { x, y, z }
        : undefined;
      const entry = await memory.remember({
        category: category as MemoryCategory,
        text,
        dimension: bot.game.dimension,
        position
      });
      return factory.createResponse(`Saved world memory (${entry.category}) at ${new Date(entry.timestamp).toISOString()}: ${entry.text}`);
    }
  );

  factory.registerTool(
    'recall-world-memory',
    'Search persistent world knowledge from earlier sessions.',
    {
      query: z.string().optional().default(''),
      category: z.enum(categories).optional(),
      limit: z.number().int().min(1).max(100).optional().default(30)
    },
    async ({ query, category, limit }) => {
      const entries = await memory.search(query, category, limit);
      if (entries.length === 0) return factory.createResponse('No matching world memories found.');
      return factory.createResponse(entries.map(entry =>
        `[${entry.category}] ${new Date(entry.timestamp).toISOString()} ${entry.dimension ?? ''} ${entry.position ? `@${entry.position.x},${entry.position.y},${entry.position.z}` : ''} — ${entry.text}`
      ).join('\n'));
    }
  );
}
