import { Fragment } from "react";

/**
 * Tiny, safe renderer for the light Markdown the assistant uses: paragraphs, line breaks,
 * **bold**, *italic*, bulleted and numbered lists. Everything else is shown as plain text.
 */

function inline(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const pattern = /(\*\*[^*\n]+?\*\*|__[^_\n]+?__|\*[^*\s][^*\n]*?\*|_[^_\s][^_\n]*?_)/g;
  let last = 0;
  let index = 0;
  for (const match of text.matchAll(pattern)) {
    const at = match.index ?? 0;
    if (at > last) nodes.push(text.slice(last, at));
    const token = match[0];
    const strong = token.startsWith("**") || token.startsWith("__");
    const inner = strong ? token.slice(2, -2) : token.slice(1, -1);
    nodes.push(strong ? <strong key={`${keyPrefix}-${index}`}>{inner}</strong> : <em key={`${keyPrefix}-${index}`}>{inner}</em>);
    last = at + token.length;
    index += 1;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

function lines(text: string, keyPrefix: string): React.ReactNode {
  const parts = text.split("\n");
  return parts.map((part, index) => (
    <Fragment key={`${keyPrefix}-${index}`}>
      {index > 0 && <br />}
      {inline(part, `${keyPrefix}-${index}`)}
    </Fragment>
  ));
}

const BULLET = /^\s*[-*•]\s+/;
const NUMBER = /^\s*\d+[.)]\s+/;

export function MessageText({ text, className }: { text: string; className?: string }) {
  const blocks = text.replace(/\r/g, "").split(/\n{2,}/).map((block) => block.replace(/^#+\s*/gm, "").trim()).filter(Boolean);
  return (
    <div className={className}>
      {blocks.map((block, blockIndex) => {
        const rows = block.split("\n");
        if (rows.every((row) => BULLET.test(row)) || rows.every((row) => NUMBER.test(row))) {
          const ordered = NUMBER.test(rows[0]);
          const items = rows.map((row, index) => <li key={index}>{inline(row.replace(ordered ? NUMBER : BULLET, ""), `${blockIndex}-${index}`)}</li>);
          return ordered ? <ol key={blockIndex}>{items}</ol> : <ul key={blockIndex}>{items}</ul>;
        }
        return <p key={blockIndex}>{lines(block, String(blockIndex))}</p>;
      })}
    </div>
  );
}
