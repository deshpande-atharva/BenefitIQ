import type { ClientBase } from 'pg';

export type InsertRow = Record<string, unknown>;

const batchSize = 2_000;

/** Buffers rows per table and inserts them in batches. Parents must be flushed before children. */
export class BatchInserter {
  readonly #client: ClientBase;
  readonly #versionId: string;
  readonly #tables: readonly string[];
  readonly #pending = new Map<string, InsertRow[]>();

  constructor(client: ClientBase, versionId: string, tables: readonly string[]) {
    this.#client = client;
    this.#versionId = versionId;
    this.#tables = tables;
  }

  add(table: string, row: InsertRow): void {
    if (!this.#tables.includes(table)) throw new Error(`Unexpected table ${table}`);
    const rows = this.#pending.get(table) ?? [];
    rows.push({ dataset_version_id: this.#versionId, ...row });
    this.#pending.set(table, rows);
  }

  async flushIfLarge(): Promise<void> {
    if ([...this.#pending.values()].some((rows) => rows.length >= batchSize)) await this.flush();
  }

  /** Inserts everything pending, in the declared table order. */
  async flush(): Promise<void> {
    for (const table of this.#tables) {
      const rows = this.#pending.get(table) ?? [];
      this.#pending.delete(table);
      for (let start = 0; start < rows.length; start += batchSize) {
        const batch = rows.slice(start, start + batchSize);
        const columns = Object.keys(batch[0] ?? {}).join(', ');
        // PostgreSQL text cannot hold NUL characters.
        const payload = JSON.stringify(batch).replaceAll('\\u0000', '\\ufffd');
        await this.#client.query(
          `INSERT INTO plan.${table} (${columns})
           SELECT ${columns} FROM jsonb_populate_recordset(NULL::plan.${table}, $1::jsonb)`,
          [payload],
        );
      }
    }
  }
}
