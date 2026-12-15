import { GUIDES, Guide } from "./content.js";

// The Dashboard guides for AI agents: how each part of the SashiDo
// Dashboard is used, which tool does the same, and the address of every
// page. They come with the server (scripts/sync-guides.mjs), so an agent
// can say where something is done instead of guessing.

/** The line under the title: what the guide is about */
function about(guide: Guide): string {
  const lines = guide.text.split("\n").map((line) => line.trim());
  const first = lines.find((line) => line && !line.startsWith("#"));
  return (first || "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\*\*/g, "")
    .slice(0, 200);
}

export function listGuides(): Array<{ id: string; title: string; about: string }> {
  return GUIDES.map((guide) => ({ id: guide.id, title: guide.title, about: about(guide) }));
}

// words that say nothing of what is asked
const COMMON = new Set(
  "the and for how where what when which with from into can could does did you your our are was have has that this there here want need get make use its not any all one new now way".split(" "),
);

const words = (value: string) =>
  value
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 2 && !COMMON.has(word))
    // "invoices" finds "invoice", "backups" finds "backup"
    .map((word) => (word.length > 4 && word.endsWith("s") ? word.slice(0, -1) : word));

/**
 * The guides for a question, the best first: by name when the topic is a
 * guide's name, else by what of the question each one speaks of. A word few
 * guides use says more than one they all use; a word in the title counts
 * most, then in a heading, then how often the text uses it for its length.
 */
export function findGuides(topic: string): Guide[] {
  const asked = topic.trim().toLowerCase();
  const named = GUIDES.find(
    (guide) => guide.id === asked || guide.id === asked.replace(/\s+/g, "-") || guide.title.toLowerCase() === asked,
  );
  if (named) {
    return [named];
  }
  const wanted = Array.from(new Set(words(asked)));
  if (!wanted.length) {
    return [];
  }
  const parts = GUIDES.map((guide) => ({
    guide,
    title: `${guide.id} ${guide.title}`.toLowerCase(),
    headings: guide.text
      .split("\n")
      .filter((line) => line.startsWith("#"))
      .join(" ")
      .toLowerCase(),
    text: guide.text.toLowerCase(),
  }));
  const weight = (word: string) => {
    const usedBy = parts.filter((part) => part.text.includes(word) || part.title.includes(word)).length;
    return usedBy ? Math.log(1 + parts.length / usedBy) : 0;
  };
  return parts
    .map((part) => {
      let score = 0;
      for (const word of wanted) {
        const place = part.title.includes(word) ? 8 : part.headings.includes(word) ? 3 : 0;
        // how much the guide speaks of it, for its length: a long guide
        // names many things once, a short one is about what it repeats
        const times = part.text.split(word).length - 1;
        const often = (30 * times) / Math.sqrt(part.text.length);
        score += (place + often) * weight(word);
      }
      return { guide: part.guide, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.guide);
}
