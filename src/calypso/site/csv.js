// A table as CSV: lines marked # that say what it is, the column names, then the
// rows. A missing value is left empty. Keep the text to plain letters: Excel
// guesses the encoding, and gets ° wrong.
export function toCsv({ notes = [], columns, rows }) {
  const cell = (v) => (v == null ? '' : /[",\n]/.test(v) ? `"${String(v).replaceAll('"', '""')}"` : String(v));
  const lines = [...notes.map((n) => `# ${n}`), ...[columns, ...rows].map((r) => r.map(cell).join(','))];
  return new TextEncoder().encode(`${lines.join('\r\n')}\r\n`);
}
