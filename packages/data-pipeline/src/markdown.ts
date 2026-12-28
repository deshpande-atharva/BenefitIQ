const cell = (value: string | number) =>
  (typeof value === 'number' ? value.toLocaleString('en-US') : value).replaceAll('|', '\\|');

export function table(headings: string[], rows: (string | number)[][]): string {
  return [headings, headings.map(() => '---'), ...rows]
    .map((row) => `| ${row.map(cell).join(' | ')} |`)
    .join('\n');
}
