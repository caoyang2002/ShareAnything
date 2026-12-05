'use client';

import { ReactNode, useMemo } from 'react';

interface MarkdownPreviewProps {
  content: string;
  className?: string;
}

function safeUrl(raw: string): string | null {
  const url = raw.trim();
  if (!url) return null;
  if (/^(https?:\/\/|mailto:)/i.test(url)) return url;
  if (/^(\/|#|\.\/|\.\.\/)/.test(url)) return url;
  if (/^data:image\/(png|jpe?g|gif|webp|svg\+xml);base64,/i.test(url)) return url;
  return null;
}

function parseInline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern =
    /(!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)|\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)|\*\*([^*]+)\*\*|__([^_]+)__|~~([^~]+)~~|`([^`]+)`|\*([^*]+)\*|_([^_]+)_)/;
  let rest = text;
  let index = 0;

  while (rest.length > 0) {
    const match = rest.match(pattern);
    if (!match || match.index === undefined) {
      nodes.push(rest);
      break;
    }

    if (match.index > 0) {
      nodes.push(rest.slice(0, match.index));
    }

    const key = `${keyPrefix}-${index++}`;

    if (match[3] !== undefined) {
      const src = safeUrl(match[3]);
      nodes.push(
        src ? (
          <img
            key={key}
            src={src}
            alt={match[2] || ''}
            loading="lazy"
            className="my-3 max-h-96 rounded-lg border border-slate-200 object-contain"
          />
        ) : (
          <span key={key}>{match[2]}</span>
        )
      );
    } else if (match[4]) {
      const href = safeUrl(match[5]);
      if (href) {
        const external = /^https?:\/\//i.test(href);
        nodes.push(
          <a
            key={key}
            href={href}
            target={external ? '_blank' : undefined}
            rel={external ? 'noopener noreferrer' : undefined}
            className="text-blue-600 underline decoration-blue-300 underline-offset-2 hover:text-blue-700"
          >
            {parseInline(match[4], key)}
          </a>
        );
      } else {
        nodes.push(<span key={key}>{match[4]}</span>);
      }
    } else if (match[6] || match[7]) {
      nodes.push(
        <strong key={key} className="font-semibold text-slate-900">
          {parseInline(match[6] || match[7], key)}
        </strong>
      );
    } else if (match[8]) {
      nodes.push(
        <del key={key} className="text-slate-500">
          {parseInline(match[8], key)}
        </del>
      );
    } else if (match[9]) {
      nodes.push(
        <code
          key={key}
          className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[0.85em] text-rose-600"
        >
          {match[9]}
        </code>
      );
    } else if (match[10] || match[11]) {
      nodes.push(
        <em key={key} className="italic">
          {parseInline(match[10] || match[11], key)}
        </em>
      );
    }

    rest = rest.slice(match.index + match[0].length);
  }

  return nodes;
}

function isBlockStarter(line: string): boolean {
  return (
    /^(#{1,6})\s+/.test(line) ||
    /^```/.test(line) ||
    /^>\s?/.test(line) ||
    /^\s*([-*+])\s+/.test(line) ||
    /^\s*\d+\.\s+/.test(line) ||
    /^(?:---+|\*\*\*+|___+)\s*$/.test(line) ||
    /^\s*\|.*\|\s*$/.test(line)
  );
}

function renderTable(rows: string[], key: string): ReactNode {
  const cells = rows.map((row) =>
    row
      .trim()
      .replace(/^\||\|$/g, '')
      .split('|')
      .map((cell) => cell.trim())
  );
  const [header, ...body] = cells;

  return (
    <div key={key} className="my-4 overflow-x-auto rounded-lg border border-slate-200">
      <table className="min-w-full border-collapse text-sm">
        <thead className="bg-slate-50">
          <tr>
            {header.map((cell, cellIndex) => (
              <th
                key={cellIndex}
                className="border-b border-slate-200 px-3 py-2 text-left font-semibold text-slate-700"
              >
                {parseInline(cell, `${key}-h-${cellIndex}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {body.map((row, rowIndex) => (
            <tr key={rowIndex} className="odd:bg-white even:bg-slate-50/60">
              {row.map((cell, cellIndex) => (
                <td
                  key={cellIndex}
                  className="border-b border-slate-100 px-3 py-2 align-top text-slate-600"
                >
                  {parseInline(cell, `${key}-r-${rowIndex}-${cellIndex}`)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function parseMarkdown(content: string): ReactNode[] {
  const lines = content.replace(/\r\n?/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let index = 0;
  let key = 0;
  const nextKey = () => `md-${key++}`;

  while (index < lines.length) {
    const line = lines[index];

    if (/^\s*$/.test(line)) {
      index += 1;
      continue;
    }

    const fence = line.match(/^```\s*([\w+-]*)\s*$/);
    if (fence) {
      const codeLines: string[] = [];
      index += 1;
      while (index < lines.length && !/^```\s*$/.test(lines[index])) {
        codeLines.push(lines[index]);
        index += 1;
      }
      index += 1;
      blocks.push(
        <div key={nextKey()} className="my-4 overflow-hidden rounded-lg border border-slate-800 bg-slate-900">
          {fence[1] && (
            <div className="border-b border-slate-700 px-3 py-1.5 text-xs font-medium uppercase tracking-wide text-slate-400">
              {fence[1]}
            </div>
          )}
          <pre className="overflow-x-auto p-4 text-xs leading-5 text-slate-100">
            <code>{codeLines.join('\n')}</code>
          </pre>
        </div>
      );
      continue;
    }

    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    if (heading) {
      const level = heading[1].length;
      const sizes = [
        'text-2xl',
        'text-xl',
        'text-lg',
        'text-base',
        'text-sm',
        'text-sm',
      ];
      const Tag = `h${level}` as 'h1';
      blocks.push(
        <Tag
          key={nextKey()}
          className={`mb-3 mt-6 font-semibold text-slate-900 ${sizes[level - 1]} ${
            level === 1 ? 'border-b border-slate-200 pb-2' : ''
          }`}
        >
          {parseInline(heading[2], nextKey())}
        </Tag>
      );
      index += 1;
      continue;
    }

    if (/^(?:---+|\*\*\*+|___+)\s*$/.test(line)) {
      blocks.push(<hr key={nextKey()} className="my-6 border-slate-200" />);
      index += 1;
      continue;
    }

    if (/^>\s?/.test(line)) {
      const quoteLines: string[] = [];
      while (index < lines.length && /^>\s?/.test(lines[index])) {
        quoteLines.push(lines[index].replace(/^>\s?/, ''));
        index += 1;
      }
      blocks.push(
        <blockquote
          key={nextKey()}
          className="my-4 border-l-4 border-blue-200 bg-blue-50/60 px-4 py-1 text-slate-600"
        >
          {parseMarkdown(quoteLines.join('\n'))}
        </blockquote>
      );
      continue;
    }

    const isTableStart =
      /\|/.test(line) &&
      index + 1 < lines.length &&
      /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(lines[index + 1]);
    if (isTableStart) {
      const tableLines: string[] = [];
      while (index < lines.length && /\|/.test(lines[index]) && lines[index].trim()) {
        tableLines.push(lines[index]);
        index += 1;
      }
      const header = tableLines[0];
      const body = tableLines.slice(2);
      blocks.push(renderTable([header, ...body], nextKey()));
      continue;
    }

    if (/^\s*([-*+])\s+/.test(line)) {
      const items: string[] = [];
      while (index < lines.length && /^\s*([-*+])\s+/.test(lines[index])) {
        items.push(lines[index].replace(/^\s*([-*+])\s+/, ''));
        index += 1;
      }
      blocks.push(
        <ul key={nextKey()} className="my-3 list-disc space-y-1 pl-6 text-slate-700">
          {items.map((item, itemIndex) => (
            <li key={itemIndex}>{parseInline(item, `${nextKey()}-${itemIndex}`)}</li>
          ))}
        </ul>
      );
      continue;
    }

    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (index < lines.length && /^\s*\d+\.\s+/.test(lines[index])) {
        items.push(lines[index].replace(/^\s*\d+\.\s+/, ''));
        index += 1;
      }
      blocks.push(
        <ol key={nextKey()} className="my-3 list-decimal space-y-1 pl-6 text-slate-700">
          {items.map((item, itemIndex) => (
            <li key={itemIndex}>{parseInline(item, `${nextKey()}-${itemIndex}`)}</li>
          ))}
        </ol>
      );
      continue;
    }

    const paragraph: string[] = [];
    while (
      index < lines.length &&
      !/^\s*$/.test(lines[index]) &&
      (paragraph.length === 0 || !isBlockStarter(lines[index]))
    ) {
      paragraph.push(lines[index].trim());
      index += 1;
    }
    blocks.push(
      <p key={nextKey()} className="my-3 leading-7 text-slate-700">
        {parseInline(paragraph.join(' '), nextKey())}
      </p>
    );
  }

  return blocks;
}

export default function MarkdownPreview({ content, className = '' }: MarkdownPreviewProps) {
  const rendered = useMemo(() => parseMarkdown(content || ''), [content]);

  return (
    <div className={`markdown-preview text-sm ${className}`}>
      {rendered.length > 0 ? (
        rendered
      ) : (
        <p className="text-sm text-slate-400">空文档</p>
      )}
    </div>
  );
}
