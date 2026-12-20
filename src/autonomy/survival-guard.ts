import type { Bot } from 'mineflayer';
import { WorldMemory } from './world-memory.js';
import { BotActionCoordinator } from './action-coordinator.js';

const SAFE_FOOD = /^(apple|bread|baked_potato|carrot|beetroot|melon_slice|sweet_berries|glow_berries|golden_carrot|golden_apple|enchanted_golden_apple|dried_kelp|cooked_(beef|porkchop|chicken|mutton|rabbit|cod|salmon)|mushroom_stew|rabbit_stew|beetroot_soup)$/;

export interface SurvivalGuardStatus {
  running: boolean;
  lastAction: string;
  lastActionAt: number | null;
}

/**
 * Conservative local safety loop. It only consumes known safe food when hunger is low;
 * it does not attack, dig, place blocks, or move the player without an explicit goal.
 */
export class SurvivalGuard {
  private timer: ReturnType<typeof setInterval> | null = null;
  private busy = false;
  private deathRecorded = false;
  private status: SurvivalGuardStatus = { running: false, lastAction: 'none', lastActionAt: null };

  constructor(private readonly getBot: () => Bot, private readonly memory: WorldMemory, private readonly actionCoordinator: BotActionCoordinator = new BotActionCoordinator()) {}

  start(): SurvivalGuardStatus {
    if (this.timer) return this.status;
    this.status.running = true;
    this.timer = setInterval(() => { void this.tick(); }, 4000);
    void this.tick();
    return this.status;
  }

  stop(): SurvivalGuardStatus {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.status.running = false;
    return this.status;
  }

  getStatus(): SurvivalGuardStatus {
    return { ...this.status };
  }

  private async tick(): Promise<void> {
    if (this.busy || !this.timer) return;
    this.busy = true;
    try {
      await this.actionCoordinator.runExclusive('survival-guard', async () => {
        if (this.timer) await this.tickWithLock();
      });
    } finally {
      this.busy = false;
    }
  }

  private async tickWithLock(): Promise<void> {
    try {
      const bot = this.getBot();
      if (bot.health <= 0) {
        if (!this.deathRecorded) {
          const p = bot.entity.position;
          await this.memory.remember({
            category: 'death',
            text: 'Bot died. Last observed death location recorded for recovery.',
            dimension: bot.game.dimension,
            position: { x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) }
          });
          this.deathRecorded = true;
          this.note('recorded death location');
        }
        return;
      }
      if (this.deathRecorded) {
        await this.memory.remember({
          category: 'note',
          text: 'Bot is alive again after a death; inspect inventory and last death location before resuming the previous task.',
          dimension: bot.game.dimension,
          position: { x: Math.floor(bot.entity.position.x), y: Math.floor(bot.entity.position.y), z: Math.floor(bot.entity.position.z) }
        });
        this.deathRecorded = false;
        this.note('recorded post-death recovery');
      }
      if (bot.food > 14) return;
      const food = bot.inventory.items().find(item => SAFE_FOOD.test(item.name));
      if (!food) {
        this.note('low hunger; no safe food in inventory');
        return;
      }
      await bot.equip(food, 'hand');
      await bot.consume();
      this.note(`ate ${food.name}`);
    } catch (error) {
      this.note(`survival check failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private note(action: string): void {
    this.status.lastAction = action;
    this.status.lastActionAt = Date.now();
  }
}
