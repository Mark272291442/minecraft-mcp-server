import { mkdir, readFile, writeFile } from 'node:fs/promises';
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
  version: 1;
  entries: WorldMemoryEntry[];
}

const MAX_ENTRIES = 2000;

/** Small durable journal. Writes are serialized so concurrent MCP calls cannot corrupt the file. */
export class WorldMemory {
  private readonly filePath: string;
  private entries: WorldMemoryEntry[] = [];
  private loadPromise: Promise<void>;
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(filePath = process.env.MINECRAFT_AGENT_MEMORY ?? '.minecraft-agent-memory.json') {
    this.filePath = resolve(filePath);
    this.loadPromise = this.load();
  }

  private async load(): Promise<void> {
    try {
      const raw = await readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as MemoryDocument;
      if (parsed.version === 1 && Array.isArray(parsed.entries)) {
        this.entries = parsed.entries.slice(-MAX_ENTRIES);
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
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
      .slice(-Math.max(1, Math.min(limit, 100)))
      .reverse();
  }

  async count(): Promise<number> {
    await this.loadPromise;
    return this.entries.length;
  }

  private async persist(): Promise<void> {
    const document: MemoryDocument = { version: 1, entries: this.entries };
    this.writeQueue = this.writeQueue.then(async () => {
      await mkdir(dirname(this.filePath), { recursive: true });
      await writeFile(this.filePath, JSON.stringify(document, null, 2), 'utf8');
    });
    await this.writeQueue;
  }
}
