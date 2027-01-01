/** The Markdown the script editor understands, and what its toolbar does to the text. Drawn by components/content/Markdown.tsx. */

export type Block =
  | { type: "heading"; level: number; text: string }
  | { type: "text" | "quote" | "code"; text: string }
  | { type: "list"; items: { text: string; depth: number; number?: number; done?: boolean }[] }
  | { type: "rule" };

const HEADING = /^ {0,3}(#{1,6})\s+(.*)$/;
const ITEM = /^(\s*)(?:[-*+]|(\d{1,9})[.)])\s+(?:\[([ xX])\]\s+)?(.*)$/;
const QUOTE = /^ {0,3}>\s?/;
const RULE = /^ {0,3}([-*_])(?:\s*\1){2,}\s*$/;
const FENCE = /^ {0,3}```/;

export function parseMarkdown(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const out: Block[] = [];
  /** Joins the lines from `i` that pass the test. */
  const run = (i: number, test: (l: string) => boolean) => {
    let end = i;
    while (end < lines.length && test(lines[end])) end++;
    return end;
  };
  const special = (l: string) => HEADING.test(l) || ITEM.test(l) || QUOTE.test(l) || RULE.test(l) || FENCE.test(l);
  for (let i = 0; i < lines.length; ) {
    const line = lines[i];
    const heading = HEADING.exec(line);
    if (!line.trim()) i++;
    else if (FENCE.test(line)) {
      const end = run(i + 1, (l) => !FENCE.test(l));
      out.push({ type: "code", text: lines.slice(i + 1, end).join("\n") });
      i = end + 1;
    } else if (heading) {
      out.push({ type: "heading", level: heading[1].length, text: heading[2] });
      i++;
    } else if (RULE.test(line)) {
      out.push({ type: "rule" });
      i++;
    } else if (QUOTE.test(line)) {
      const end = run(i, (l) => QUOTE.test(l));
      out.push({ type: "quote", text: lines.slice(i, end).map((l) => l.replace(QUOTE, "")).join("\n") });
      i = end;
    } else if (ITEM.test(line)) {
      const end = run(i, (l) => ITEM.test(l) && !RULE.test(l));
      const items = lines.slice(i, end).map((l) => {
        const [, space, number, box, text] = ITEM.exec(l)!;
        const depth = Math.min(4, Math.floor(space.replaceAll("\t", "  ").length / 2));
        return { text, depth, ...(number && { number: Number(number) }), ...(box && { done: box !== " " }) };
      });
      out.push({ type: "list", items });
      i = end;
    } else {
      const end = run(i + 1, (l) => !!l.trim() && !special(l));
      out.push({ type: "text", text: lines.slice(i, end).join("\n") });
      i = end;
    }
  }
  return out;
}

/** The text without its marks, for the cards. */
export const plainText = (source: string) =>
  parseMarkdown(source)
    .map((b) => (b.type === "rule" ? "" : b.type === "list" ? b.items.map((x) => x.text).join(", ") : b.text))
    .filter(Boolean)
    .join(" ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|__|~~|`)(.+?)\1/g, "$2")
    .replace(/(^|[^\w*])[*_]([^*_]+)[*_](?!\w)/g, "$1$2")
    .replace(/\s+/g, " ")
    .trim();

/** A title for a script without one. Cut by characters: half an emoji isn't valid text and the server refuses it. */
export const titleFrom = (source: string) => [...plainText(source)].slice(0, 80).join("").trim();

/** Replace `from`-`to` with `text` and then select `select`. */
export interface Edit {
  from: number;
  to: number;
  text: string;
  select: [number, number];
}

/** Puts a mark such as ** around the selection, or takes it away. */
export function toggleMark(value: string, start: number, end: number, mark: string): Edit {
  const inside = value.slice(start, end);
  const n = mark.length;
  if (value.slice(start - n, start) === mark && value.slice(end, end + n) === mark && !(n === 1 && value[start - 2] === mark && value[start - 3] !== mark))
    return { from: start - n, to: end + n, text: inside, select: [start - n, end - n] };
  return { from: start, to: end, text: mark + inside + mark, select: [start + n, end + n] };
}

const PREFIX = /^(\s*)(?:#{1,6}\s+|>\s?|(?:[-*+]|\d{1,9}[.)])\s+(?:\[[ xX]\]\s+)?)?/;
export type Line = "## " | "- " | "1. " | "- [ ] " | "> ";

/** Turns the selected lines into a heading, list... or back into plain text when they already are. */
export function toggleLines(value: string, start: number, end: number, prefix: Line): Edit {
  // From 0, lastIndexOf would still find a line break at 0.
  const from = start ? value.lastIndexOf("\n", start - 1) + 1 : 0;
  // A selection that ends where a line starts doesn't include that line.
  const next = value.indexOf("\n", end > start && value[end - 1] === "\n" ? end - 1 : end);
  const to = next < 0 ? value.length : next;
  const lines = value.slice(from, to).split("\n");
  const has = (l: string) => {
    const mark = PREFIX.exec(l)![0].trim();
    return prefix === "1. " ? /^\d/.test(mark) : prefix === "- " ? /^[-*+]$/.test(mark) : prefix === "- [ ] " ? mark.includes("[") : mark === prefix.trim();
  };
  const off = lines.every(has);
  let n = 0;
  const text = lines
    .map((l) => l.replace(PREFIX, (_, space: string) => space + (off ? "" : prefix === "1. " ? `${++n}. ` : prefix)))
    .join("\n");
  const at = Math.max(from, start + text.split("\n")[0].length - lines[0].length);
  return { from, to, text, select: start === end ? [at, at] : [from, from + text.length] };
}

/** Enter inside a list or quote starts the next item; on an empty one it ends the list. Null where Enter is only Enter. */
export function continueLine(value: string, at: number): Edit | null {
  const from = value.lastIndexOf("\n", at - 1) + 1;
  const line = value.slice(from, at);
  const m = /^(\s*)(?:([-*+])|(\d{1,9})([.)])|(>))(\s+)(\[[ xX]\]\s+)?/.exec(line);
  if (!m) return null;
  const [mark, space, bullet, number, dot, quote, gap, box] = m;
  if (line.length === mark.length) {
    if (value[at] !== undefined && value[at] !== "\n") return null;
    return { from, to: at, text: "", select: [from, from] };
  }
  const text = `\n${space}${bullet ?? quote ?? Number(number) + 1 + dot}${gap}${box ? "[ ] " : ""}`;
  return { from: at, to: at, text, select: [at + text.length, at + text.length] };
}
