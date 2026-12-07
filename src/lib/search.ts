// Smart search for every list. The words are matched one by one, in any order, anywhere in the row's text, ignoring
// capitals: "menon edappal" finds Rajesh Menon of Edappal, "1056" finds estimate or bill 1056, "5000" finds a 5,000 rupee entry.

/** The words typed, lower-case, at most six. */
export function words(q: string): string[] {
  return q.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 6);
}

/** Does every word appear somewhere in the text? For lists searched in code rather than in the database. */
export function matches(text: string, q: string): boolean {
  const hay = text.toLowerCase();
  return words(q).every((word) => hay.includes(word));
}

/**
 * SQL that keeps only rows whose text (`hay`, built from the row's columns) holds every word. The words are
 * numbered parameters starting at `from`, so put `...params` at that place in the query's list.
 * `instr` is used instead of LIKE, so a typed % or _ is just a letter.
 */
export function matchSql(hay: string, q: string, from: number): { sql: string; params: string[] } {
  const list = words(q);
  if (list.length === 0) return { sql: "1 = 1", params: [] };
  const text = `lower(${hay})`;
  return { sql: list.map((_, i) => `instr(${text}, ?${from + i}) > 0`).join(" AND "), params: list };
}

/** Joins columns into one searchable text. Missing values count as empty. */
export const hay = (...columns: string[]) => columns.map((c) => `COALESCE(${c}, '')`).join(" || ' ' || ");

/** A phone number with its spaces and dashes taken out, so "98470 12345" and "9847012345" find each other. */
export const plainPhone = (column: string) => `replace(replace(replace(${column}, ' ', ''), '-', ''), '+', '')`;
