import { createReadStream } from 'node:fs';
import { parse, type Info } from 'csv-parse';
import { parse as parseSync } from 'csv-parse/sync';

export class Row {
  readonly line: number;
  readonly values: readonly string[];
  readonly #columns: ReadonlyMap<string, number>;

  constructor(line: number, values: readonly string[], columns: ReadonlyMap<string, number>) {
    this.line = line;
    this.values = values;
    this.#columns = columns;
  }

  get(column: string): string {
    const index = this.#columns.get(column);
    if (index === undefined) throw new Error(`Column ${column} is not in the file`);
    return this.values[index] ?? '';
  }

  toObject(): Record<string, string> {
    return Object.fromEntries(
      [...this.#columns].map(([name, index]) => [name, this.values[index] ?? '']),
    );
  }
}

export interface MalformedRow {
  line: number;
  raw: string;
  message: string;
}

export interface CsvBatch {
  header: readonly string[];
  rows: Row[];
  malformed: MalformedRow[];
}

// Longer than any record in these files, so an unclosed quote cannot swallow the rest of a file.
const maximumRecordLength = 1_000_000;

/** The streaming parser accepts stray quotes, so rows that contain a quote are checked strictly. */
function hasInvalidQuotes(raw: string): boolean {
  try {
    parseSync(raw, { relax_column_count: true });
    return false;
  } catch {
    return true;
  }
}

/**
 * Streams a CSV file in batches. Rows with invalid quotes or the wrong number of columns are
 * returned as malformed. A quote that never closes hides where rows end, so it fails the whole file.
 * `line` is the physical line on which the record ends.
 */
export async function* readCsv(path: string, batchSize = 2_000): AsyncGenerator<CsvBatch> {
  let malformed: MalformedRow[] = [];
  const source = createReadStream(path);
  const parser = parse({
    bom: true,
    info: true,
    raw: true,
    relax_column_count: true,
    relax_quotes: true,
    max_record_size: maximumRecordLength,
  });
  source.on('error', (error) => parser.destroy(error));
  source.pipe(parser);

  let header: string[] | undefined;
  let columns = new Map<string, number>();
  let rows: Row[] = [];
  for await (const item of parser as AsyncIterable<{ info: Info; record: string[]; raw: string }>) {
    const { info, record, raw } = item;
    if (!header) {
      header = record;
      columns = new Map(record.map((name, index) => [name, index]));
      if (columns.size !== record.length) throw new Error('The header has duplicate columns');
      continue;
    }
    if (record.length !== header.length) {
      const message = `Expected ${String(header.length)} columns, found ${String(record.length)}`;
      malformed.push({ line: info.lines, raw: raw.trimEnd(), message });
    } else if (record.some((value) => value.includes('"')) && hasInvalidQuotes(raw)) {
      malformed.push({ line: info.lines, raw: raw.trimEnd(), message: 'Invalid quotes' });
    } else {
      rows.push(new Row(info.lines, record, columns));
    }
    if (rows.length >= batchSize) {
      yield { header, rows, malformed };
      rows = [];
      malformed = [];
    }
  }
  if (!header) throw new Error('The file is empty');
  yield { header, rows, malformed };
}
