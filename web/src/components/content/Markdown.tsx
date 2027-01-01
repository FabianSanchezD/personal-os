import type { ReactNode } from "react";
import { parseMarkdown, type Block } from "@/lib/markdown";

const INLINE = /(`+)(.+?)\1|\*\*\*(.+?)\*\*\*|\*\*(.+?)\*\*|__(.+?)__|~~(.+?)~~|\*([^\s*](?:[^*]*[^\s*])?)\*|(?<!\w)_([^\s_](?:[^_]*[^\s_])?)_(?!\w)|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>)]+)/;

/** Bold, links and the rest as elements. Nothing is ever read as HTML, and only web links work. */
function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  let rest = text;
  while (rest) {
    const m = INLINE.exec(rest);
    if (!m) break;
    if (m.index) out.push(rest.slice(0, m.index));
    const key = out.length;
    const [all, , code, both, bold, bold2, strike, em, em2, label, href, bare] = m;
    if (code) out.push(<code key={key} className="rounded bg-active px-1 py-0.5 font-mono text-[0.9em]">{code}</code>);
    else if (both) out.push(<strong key={key} className="font-semibold"><em>{inline(both)}</em></strong>);
    else if (bold ?? bold2) out.push(<strong key={key} className="font-semibold">{inline(bold ?? bold2)}</strong>);
    else if (strike) out.push(<s key={key} className="text-muted">{inline(strike)}</s>);
    else if (em ?? em2) out.push(<em key={key}>{inline(em ?? em2)}</em>);
    else
      out.push(
        <a key={key} href={href ?? bare} target="_blank" rel="noopener noreferrer" className="break-words text-accent-ink hover:underline">
          {label ?? bare}
        </a>,
      );
    rest = rest.slice(m.index + all.length);
  }
  if (rest) out.push(rest);
  return out;
}

const SIZES = ["text-2xl", "text-xl", "text-lg", "text-base", "text-sm", "text-sm"];

function draw(b: Block, key: number) {
  switch (b.type) {
    case "heading": {
      const H = `h${Math.min(6, b.level + 1)}` as "h2";
      return <H key={key} className={`pt-2 font-semibold tracking-tight first:pt-0 ${SIZES[b.level - 1]}`}>{inline(b.text)}</H>;
    }
    case "rule":
      return <hr key={key} className="border-line-strong" />;
    case "code":
      return <pre key={key} className="overflow-x-auto rounded-lg border border-line bg-surface-2 p-3 font-mono text-[13px]">{b.text}</pre>;
    case "quote":
      return <blockquote key={key} className="border-l-2 border-line-strong pl-4 whitespace-pre-wrap text-muted">{inline(b.text)}</blockquote>;
    case "list":
      return (
        <ul key={key} className="space-y-1">
          {b.items.map((x, n) => (
            <li key={n} className="flex gap-2.5" style={{ marginLeft: `${x.depth * 1.25}rem` }}>
              {x.done === undefined ? (
                <span className="num min-w-4 shrink-0 text-right text-muted">{x.number === undefined ? "•" : `${x.number}.`}</span>
              ) : (
                <input type="checkbox" checked={x.done} readOnly tabIndex={-1} className="pointer-events-none mt-1.5 shrink-0 accent-(--accent)" />
              )}
              <span className={`min-w-0 break-words ${x.done ? "text-muted line-through" : ""}`}>{inline(x.text)}</span>
            </li>
          ))}
        </ul>
      );
    default:
      return <p key={key} className="break-words whitespace-pre-wrap">{inline(b.text)}</p>;
  }
}

export function Markdown({ text }: { text: string }) {
  return <div className="space-y-4 text-base leading-relaxed">{parseMarkdown(text).map(draw)}</div>;
}
