'use client';

import React, { useMemo } from 'react';
import styles from './MessageRenderer.module.css';

interface Props {
  content: string;
  streaming?: boolean;
}

// Parse markdown-like content into structured segments for rich rendering
function parseContent(text: string) {
  const segments: Array<{ type: string; content: string; level?: number; tag?: string }> = [];
  const lines = text.split('\n');
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Headings
    const h3 = line.match(/^### (.+)/);
    const h2 = line.match(/^## (.+)/);
    const h1 = line.match(/^# (.+)/);
    if (h1) { segments.push({ type: 'heading', content: h1[1], level: 1 }); i++; continue; }
    if (h2) { segments.push({ type: 'heading', content: h2[1], level: 2 }); i++; continue; }
    if (h3) { segments.push({ type: 'heading', content: h3[1], level: 3 }); i++; continue; }

    // Governance/delegation tags
    const govTag = line.match(/^\*\*(GVM-700|DELEGATION|SOURCE|SPECULATION)[:\s](.+)\*\*$/);
    if (govTag) { segments.push({ type: 'tag', content: govTag[2], tag: govTag[1] }); i++; continue; }

    // Financial data lines (₹ prefix or percentage)
    const finLine = line.match(/^([\w\s]+):\s*(₹[\d,.]+(cr|lakh|k)?|[\d.]+%)\s*(.*)$/i);
    if (finLine) { segments.push({ type: 'metric', content: line }); i++; continue; }

    // Bullet lists
    if (line.match(/^[-*•]\s/)) {
      const items: string[] = [];
      while (i < lines.length && lines[i].match(/^[-*•]\s/)) {
        items.push(lines[i].replace(/^[-*•]\s/, ''));
        i++;
      }
      segments.push({ type: 'list', content: items.join('\n') });
      continue;
    }

    // Numbered lists
    if (line.match(/^\d+\.\s/)) {
      const items: string[] = [];
      while (i < lines.length && lines[i].match(/^\d+\.\s/)) {
        items.push(lines[i].replace(/^\d+\.\s/, ''));
        i++;
      }
      segments.push({ type: 'olist', content: items.join('\n') });
      continue;
    }

    // Horizontal rule
    if (line.match(/^---+$/)) { segments.push({ type: 'hr', content: '' }); i++; continue; }

    // Empty line
    if (line.trim() === '') { segments.push({ type: 'spacer', content: '' }); i++; continue; }

    // Paragraph
    segments.push({ type: 'para', content: line });
    i++;
  }

  return segments;
}

// Inline formatting: bold, italic, code, highlighted numbers
function renderInline(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const re = /(\*\*(.+?)\*\*)|(\*(.+?)\*)|(`(.+?)`)/g;
  let last = 0;
  let m: RegExpExecArray | null;

  while ((m = re.exec(text)) !== null) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    if (m[1]) parts.push(<strong key={m.index}>{m[2]}</strong>);
    else if (m[3]) parts.push(<em key={m.index}>{m[4]}</em>);
    else if (m[5]) parts.push(<code key={m.index} className={styles.inlineCode}>{m[6]}</code>);
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

export function MessageRenderer({ content, streaming }: Props) {
  const segments = useMemo(() => parseContent(content), [content]);

  return (
    <div className={styles.root}>
      {segments.map((seg, idx) => {
        switch (seg.type) {
          case 'heading':
            return (
              <div key={idx} className={`${styles.heading} ${styles[`h${seg.level}`]}`}>
                {renderInline(seg.content)}
              </div>
            );
          case 'tag': {
            const tagClass = {
              'GVM-700': styles.tagGvm,
              'DELEGATION': styles.tagDel,
              'SOURCE': styles.tagSrc,
              'SPECULATION': styles.tagSpec,
            }[seg.tag ?? ''] ?? styles.tagGvm;
            return (
              <div key={idx} className={`${styles.tag} ${tagClass}`}>
                <span className={styles.tagLabel}>{seg.tag}</span>
                <span>{renderInline(seg.content)}</span>
              </div>
            );
          }
          case 'metric':
            return <div key={idx} className={styles.metric}>{renderInline(seg.content)}</div>;
          case 'list':
            return (
              <ul key={idx} className={styles.list}>
                {seg.content.split('\n').map((item, j) => (
                  <li key={j} className={styles.li}>{renderInline(item)}</li>
                ))}
              </ul>
            );
          case 'olist':
            return (
              <ol key={idx} className={styles.olist}>
                {seg.content.split('\n').map((item, j) => (
                  <li key={j} className={styles.li}>{renderInline(item)}</li>
                ))}
              </ol>
            );
          case 'hr':
            return <hr key={idx} className={styles.hr} />;
          case 'spacer':
            return <div key={idx} className={styles.spacer} />;
          case 'para':
          default:
            return <p key={idx} className={styles.para}>{renderInline(seg.content)}</p>;
        }
      })}
      {streaming && <span className={styles.cursor} aria-hidden="true" />}
    </div>
  );
}
