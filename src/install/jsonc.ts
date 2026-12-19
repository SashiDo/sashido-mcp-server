/**
 * The settings of an editor, which people write by hand: JSON with
 * comments and commas at the end, as VS Code reads it. What stands inside a
 * text ("https://...") is never taken for a comment.
 */
export function parseSettings(text: string): unknown {
  const plain = text
    .replace(/^\uFEFF/, '')
    .replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (_, quoted) => quoted ?? '')
    .replace(/("(?:\\.|[^"\\])*")|,(\s*[}\]])/g, (_, quoted, end) => quoted ?? end);
  return JSON.parse(plain);
}
