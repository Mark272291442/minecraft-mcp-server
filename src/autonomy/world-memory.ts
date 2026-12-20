import { mkdir, readFile, writeFile, rename, unlink } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

export type MemoryCategory = 'location' | 'resource' | 'threat' | 'death' | 'structure' | 'biome' | 'plan' | 'note';

export interface WorldMemoryEntry {
  id: string;
  timestamp: number;
  category: MemoryCategory;
  text: string;
  dimension?: string;
  position?: { x: number; y: number; z: number };
}

interface MemoryDocument {
  version: 1 | 2;
  entries: WorldMemoryEntry[];
  taskState?: unknown;
}

const MAX_ENTRIES = 2000;

/** Small durable journal. Writes are serialized so concurrent MCP calls cannot corrupt the file. */
export class WorldMemory {
  private readonly filePath: string;
  private entries: WorldMemoryEntry[] = [];
  private taskState: unknown;
  private loadPromise: Promise<void>;
  private writeQueue: Promise<void> = Promise.resolve();
  private writeSequence = 0;

  constructor(filePath = process.env.MINECRAFT_AGENT_MEMORY ?? '.minecraft-agent-memory.json') {
    this.filePath = resolve(filePath);
    this.loadPromise = this.load();
  }

  private async load(): Promise<void> {
    try {
      const raw = await readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as MemoryDocument;
      if ((parsed.version === 1 || parsed.version === 2) && Array.isArray(parsed.entries)) {
        this.entries = parsed.entries.slice(-MAX_ENTRIES);
        this.taskState = parsed.version === 2 ? parsed.taskState : undefined;
      }
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
      if (code !== 'ENOENT') {
        throw new Error(`Unable to load world memory: ${String(error)}`);
      }
    }
  }

  async remember(entry: Omit<WorldMemoryEntry, 'id' | 'timestamp'>): Promise<WorldMemoryEntry> {
    await this.loadPromise;
    const saved: WorldMemoryEntry = {
      ...entry,
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`,
      timestamp: Date.now()
    };
    this.entries.push(saved);
    this.entries = this.entries.slice(-MAX_ENTRIES);
    await this.persist();
    return saved;
  }

  async search(query = '', category?: MemoryCategory, limit = 30): Promise<WorldMemoryEntry[]> {
    await this.loadPromise;
    const needle = query.trim().toLowerCase();
    return this.entries
      .filter(entry => (!category || entry.category === category)
        && (!needle || entry.text.toLowerCase().includes(needle)))
      .slice(-Math.max(1, Math.min(limit, MAX_ENTRIES)))
      .reverse();
  }

  async saveTaskState<T>(state: T): Promise<void> {
    await this.loadPromise;
    this.taskState = state;
    await this.persist();
  }

  async loadTaskState<T>(): Promise<T | undefined> {
    await this.loadPromise;
    return this.taskState as T | undefined;
  }

  async count(): Promise<number> {
    await this.loadPromise;
    return this.entries.length;
  }

  private async persist(): Promise<void> {
    this.writeQueue = this.writeQueue.catch(() => undefined).then(async () => {
      await mkdir(dirname(this.filePath), { recursive: true });
      const document: MemoryDocument = {
        version: 2,
        entries: this.entries,
        ...(this.taskState !== undefined ? { taskState: this.taskState } : {})
      };
      const temporaryPath = `${this.filePath}.${process.pid}.${++this.writeSequence}.tmp`;
      try {
        await writeFile(temporaryPath, JSON.stringify(document, null, 2), 'utf8');
        await rename(temporaryPath, this.filePath);
      } catch (error) {
        await unlink(temporaryPath).catch(() => undefined);
        throw error;
      }
    });
    await this.writeQueue;
  }
}
