import type { GuideIndexEntry } from "./registry";
import type { DocGuide } from "./types";

export interface FoundTask {
  guide: string;
  guideTitle: string;
  task: string;
  title: string;
  summary: string;
}

export interface Found {
  tasks: FoundTask[];
  guides: GuideIndexEntry[];
  articles: DocGuide[];
}

function words(query: string): string[] {
  return query.toLowerCase().split(/\s+/).filter(Boolean);
}

function has(text: string, terms: string[]): boolean {
  const lower = text.toLowerCase();
  return terms.every((t) => lower.includes(t));
}

export function searchGuides(index: readonly GuideIndexEntry[], articles: readonly DocGuide[], query: string): Found | null {
  const terms = words(query);
  if (terms.length === 0) return null;

  const tasks = index.flatMap((g) =>
    g.tasks
      .map((t) => ({ g, t, inTitle: has(t.title, terms), any: has(`${t.title} ${t.summary} ${g.title}`, terms) }))
      .filter((m) => m.any)
      .map((m) => ({ rank: m.inTitle ? 0 : 1, task: { guide: g.slug, guideTitle: g.title, task: m.t.id, title: m.t.title, summary: m.t.summary } })),
  );
  tasks.sort((a, b) => a.rank - b.rank);

  return {
    tasks: tasks.map((t) => t.task),
    guides: index.filter((g) => has(`${g.title} ${g.summary} ${g.area} ${g.keywords.join(" ")}`, terms)),
    articles: articles.filter((a) => has(`${a.title} ${a.summary}`, terms)),
  };
}
