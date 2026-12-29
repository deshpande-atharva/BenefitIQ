import { posix } from 'node:path';
import sax from 'sax';
import yauzl from 'yauzl';

export type Cell = string | null;
export type SheetRows = readonly (readonly Cell[])[];

/** Far above any part of the published workbooks. It stops an archive that expands without end. */
const maximumPartBytes = 64 * 1024 * 1024;

type Part = (handlers: Handlers) => Promise<void>;

interface Handlers {
  readonly open?: (name: string, attributes: Readonly<Record<string, string>>) => void;
  readonly text?: (value: string) => void;
  readonly close?: (name: string) => void;
}

const localName = (name: string) => name.slice(name.indexOf(':') + 1);

async function parse(chunks: AsyncIterable<Buffer>, handlers: Handlers): Promise<void> {
  const parser = sax.parser(true);
  const decoder = new TextDecoder('utf-8', { fatal: true });
  parser.onerror = (error) => {
    throw error;
  };
  parser.onopentag = ({ name, attributes }) =>
    handlers.open?.(localName(name), attributes as Record<string, string>);
  parser.ontext = (value) => handlers.text?.(value);
  parser.oncdata = (value) => handlers.text?.(value);
  parser.onclosetag = (name) => handlers.close?.(localName(name));
  for await (const chunk of chunks) parser.write(decoder.decode(chunk, { stream: true }));
  parser.write(decoder.decode()).close();
}

/** Counts from zero, so `A1` is column 0. */
function columnOf(reference: string): number {
  const letters = /^([A-Z]{1,3})[1-9]\d*$/.exec(reference)?.[1];
  if (letters === undefined) throw new Error(`The workbook has a cell at "${reference}"`);
  let column = 0;
  for (let index = 0; index < letters.length; index += 1)
    column = column * 26 + letters.charCodeAt(index) - 64;
  return column - 1;
}

/** Text outside phonetic guides, which repeat the reading of a string. */
class TextReader {
  #inText = false;
  #inGuide = false;
  value = '';

  open(name: string): void {
    if (name === 'rPh') this.#inGuide = true;
    if (name === 't') this.#inText = true;
  }

  text(value: string): void {
    if (this.#inText && !this.#inGuide) this.value += value;
  }

  close(name: string): void {
    if (name === 'rPh') this.#inGuide = false;
    if (name === 't') this.#inText = false;
  }
}

async function readSharedStrings(part: Part): Promise<string[]> {
  const strings: string[] = [];
  let reader = new TextReader();
  await part({
    open: (name) => {
      if (name === 'si') reader = new TextReader();
      reader.open(name);
    },
    text: (value) => {
      reader.text(value);
    },
    close: (name) => {
      reader.close(name);
      if (name === 'si') strings.push(reader.value);
    },
  });
  return strings;
}

async function readSheet(part: Part, strings: readonly string[]): Promise<SheetRows> {
  const rows: Cell[][] = [];
  let row: Cell[] = [];
  let column = 0;
  let type = 'n';
  let hasValue = false;
  let stored = '';
  let inValue = false;
  // Drawing anchors elsewhere in the part also use an element named row.
  let inData = false;
  let inline = new TextReader();
  await part({
    open: (name, attributes) => {
      if (name === 'sheetData') inData = true;
      if (!inData) return;
      if (name === 'row') {
        const number = Number(attributes.r);
        if (!Number.isInteger(number) || number <= rows.length || number > 1_048_576)
          throw new Error('The workbook has a row out of order');
        while (rows.length < number - 1) rows.push([]);
        row = [];
        rows.push(row);
      } else if (name === 'c') {
        column = columnOf(attributes.r ?? '');
        type = attributes.t ?? 'n';
        hasValue = false;
        stored = '';
        inline = new TextReader();
      } else if (name === 'v') {
        inValue = true;
        hasValue = true;
      } else inline.open(name);
    },
    text: (value) => {
      if (inValue) stored += value;
      else inline.text(value);
    },
    close: (name) => {
      if (name === 'sheetData') inData = false;
      if (name === 'v') inValue = false;
      else if (name === 'c') {
        let value = type === 'inlineStr' ? inline.value : stored;
        if (type === 's' && hasValue) {
          const shared = /^\d+$/.test(stored) ? strings[Number(stored)] : undefined;
          if (shared === undefined) throw new Error('The workbook refers to a missing string');
          value = shared;
        }
        if (value === '') return;
        while (row.length < column) row.push(null);
        row[column] = value;
      } else inline.close(name);
    },
  });
  while (rows.at(-1)?.length === 0) rows.pop();
  const width = Math.max(0, ...rows.map((cells) => cells.length));
  return rows.map((cells) => Array.from({ length: width }, (_, index) => cells[index] ?? null));
}

/**
 * Reads the stored cell values of the named sheets as text, so no number passes through a
 * floating-point value. Formulas and macros are never evaluated. A missing sheet is left out.
 */
export async function readSheets(
  path: string,
  names: readonly string[],
): Promise<ReadonlyMap<string, SheetRows>> {
  const zip = await yauzl.openPromise(path, { autoClose: false });
  try {
    const entries = new Map<string, yauzl.Entry>();
    for await (const entry of zip.eachEntry()) entries.set(entry.fileName, entry);
    const part =
      (name: string): Part =>
      async (handlers) => {
        const entry = entries.get(name);
        if (!entry) throw new Error(`The workbook has no part ${name}`);
        // The stream fails if the part turns out larger than the archive declares.
        if (entry.uncompressedSize > maximumPartBytes)
          throw new Error('A part of the workbook is too large');
        await parse(await zip.openReadStreamPromise(entry), handlers);
      };

    const relations = new Map<string, string>();
    await part('xl/workbook.xml')({
      open: (name, attributes) => {
        if (name === 'sheet' && names.includes(attributes.name ?? ''))
          relations.set(attributes['r:id'] ?? '', attributes.name ?? '');
      },
    });
    const targets = new Map<string, string>();
    await part('xl/_rels/workbook.xml.rels')({
      open: (name, attributes) => {
        const sheet = relations.get(attributes.Id ?? '');
        if (name === 'Relationship' && sheet !== undefined)
          targets.set(sheet, posix.resolve('/xl', attributes.Target ?? '').slice(1));
      },
    });
    const shared = 'xl/sharedStrings.xml';
    const strings = entries.has(shared) ? await readSharedStrings(part(shared)) : [];
    const sheets = new Map<string, SheetRows>();
    for (const [name, target] of targets) sheets.set(name, await readSheet(part(target), strings));
    return sheets;
  } finally {
    zip.close();
  }
}
