import type { Note } from './entities.ts';

const LINK = /\[\[([^[\]\n]{1,200})\]\]/g;
const key = (title: string) => title.trim().toLowerCase();

/** The titles a note links to with [[Title]]. */
export function linkedTitles(body: string): string[] {
  return [...new Set([...body.matchAll(LINK)].map((match) => match[1]!.trim()))].filter(Boolean);
}

/** Turns [[Title]] into a Markdown link that the reader handles. */
export function linksToMarkdown(body: string): string {
  return body.replaceAll(LINK, (_, title: string) => `[${title.trim().replaceAll(/([\\*_`])/g, '\\$1')}](#note=${encodeURIComponent(title.trim())})`);
}

/** Follows a renamed note, so links to it keep working. */
export function renameLinks(body: string, from: string, to: string): string {
  return body.replaceAll(LINK, (link, title: string) => (key(title) === key(from) ? `[[${to.trim()}]]` : link));
}

export function findByTitle(notes: Note[], title: string): Note | undefined {
  return notes.find((note) => key(note.title) === key(title));
}

export interface NoteGraph {
  links: { from: string; to: string }[];
  /** The notes each note links to. */
  out: Map<string, Set<string>>;
  /** The notes that link to each note. */
  back: Map<string, Set<string>>;
}

export function noteGraph(notes: Note[]): NoteGraph {
  const ids = new Map<string, string>();
  for (const note of notes) if (!ids.has(key(note.title))) ids.set(key(note.title), note.id);
  const graph: NoteGraph = { links: [], out: new Map(notes.map((n) => [n.id, new Set()])), back: new Map(notes.map((n) => [n.id, new Set()])) };
  for (const note of notes) {
    for (const title of linkedTitles(note.body)) {
      const to = ids.get(key(title));
      if (!to || to === note.id || graph.out.get(note.id)!.has(to)) continue;
      graph.links.push({ from: note.id, to });
      graph.out.get(note.id)!.add(to);
      graph.back.get(to)!.add(note.id);
    }
  }
  return graph;
}

/** Notes that share tags with this one and are not linked to it, most shared tags first. */
export function relatedNotes(note: Note, notes: Note[], graph: NoteGraph): Note[] {
  const shared = (other: Note) => other.tags.filter((tag) => note.tags.includes(tag)).length;
  return notes
    .filter((n) => n.id !== note.id && shared(n) > 0 && !graph.out.get(note.id)?.has(n.id) && !graph.back.get(note.id)?.has(n.id))
    .sort((a, b) => shared(b) - shared(a))
    .slice(0, 5);
}
