import type { ReactNode } from "react";

/** Minimal, safe markdown for summaries: headings, bold, lists, paragraphs. */
export function renderMarkdown(md: string): ReactNode[] {
  const out: ReactNode[] = [];
  let list: { ordered: boolean; items: ReactNode[] } | null = null;
  const flush = () => {
    if (!list) return;
    const k = out.length;
    out.push(list.ordered
      ? <ol key={k} className="flex list-decimal flex-col gap-050 pl-250">{list.items}</ol>
      : <ul key={k} className="flex list-disc flex-col gap-050 pl-250">{list.items}</ul>);
    list = null;
  };
  const inline = (t: string) =>
    t.split(/(\*\*[^*]+\*\*)/).map((part, i) =>
      part.startsWith("**") && part.endsWith("**") ? <strong key={i} className="font-600">{part.slice(2, -2)}</strong> : part,
    );
  for (const raw of md.split("\n")) {
    const line = raw.trim();
    if (!line) { flush(); continue; }
    const m = line.match(/^(\d+\.|[-*])\s+(.*)$/);
    const h = line.match(/^#{1,4}\s+(.*)$/);
    if (m) {
      const ordered = m[1].endsWith(".");
      if (!list || list.ordered !== ordered) { flush(); list = { ordered, items: [] }; }
      list.items.push(<li key={list.items.length}>{inline(m[2])}</li>);
    } else {
      flush();
      out.push(h ? <h3 key={out.length} className="text-title-s text-text">{inline(h[1])}</h3> : <p key={out.length}>{inline(line)}</p>);
    }
  }
  flush();
  return out;
}
