import type { ReactNode } from "react";
import { InlineLink } from "./PolicyPage";

const LINK = /\[([^\]]+)\]\(((?:\/(?!\/)|https?:\/\/)[^\s)]*)\)/g;

/** [label](/path) becomes a link; everything else stays plain text. */
function inline(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(LINK)) {
    parts.push(text.slice(last, m.index));
    parts.push(
      <InlineLink key={m.index} href={m[2]}>
        {m[1]}
      </InlineLink>
    );
    last = m.index + m[0].length;
  }
  parts.push(text.slice(last));
  return parts;
}

/** Text typed by the admin: lines are paragraphs, "## " starts a heading and "- " a list item. */
export function RichText({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  let list: string[] = [];
  const endList = () => {
    if (list.length === 0) return;
    const items = list;
    list = [];
    blocks.push(
      <ul key={blocks.length} className="list-disc space-y-1 pl-5">
        {items.map((item, i) => (
          <li key={i}>{inline(item)}</li>
        ))}
      </ul>
    );
  };
  for (const raw of text.split("\n")) {
    const lineText = raw.trim();
    if (/^[-•] /.test(lineText)) {
      list.push(lineText.slice(2));
      continue;
    }
    endList();
    if (lineText.startsWith("## ")) {
      blocks.push(
        <h3 key={blocks.length} className="pt-2 font-serif text-lg font-bold text-ink">
          {lineText.slice(3)}
        </h3>
      );
    } else if (lineText) blocks.push(<p key={blocks.length}>{inline(lineText)}</p>);
  }
  endList();
  return <>{blocks}</>;
}
