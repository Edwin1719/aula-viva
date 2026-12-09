import React, { useState } from "react";
import katex from "katex";
import { Check, Copy } from "lucide-react";

interface MathMarkdownProps {
  content: string;
}

function CodeBlock({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(code).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    });
  };

  return (
    <div className="my-2.5 overflow-hidden rounded-lg border border-slate-700/80 bg-slate-950/90">
      <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900/90 px-3 py-1.5 text-xs text-slate-400">
        <span className="font-mono font-medium text-slate-300">
          {language || "código"}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 rounded px-2 py-0.5 text-xs text-slate-300 transition-colors hover:bg-slate-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-400" />
              <span className="text-emerald-300">Copiado</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              <span>Copiar</span>
            </>
          )}
        </button>
      </div>
      <pre className="tutor-scroll overflow-x-auto p-3 text-xs leading-relaxed text-slate-200">
        <code className="font-mono">{code}</code>
      </pre>
    </div>
  );
}

function renderKatexHtml(expr: string, displayMode: boolean): string {
  try {
    return katex.renderToString(expr.trim(), {
      displayMode,
      throwOnError: false,
      strict: false,
      trust: false,
    });
  } catch {
    return expr;
  }
}

function renderInlineSegments(text: string, keyPrefix: string): React.ReactNode[] {
  // Match block math $$...$$, inline math $...$, inline code `...`, or **bold**
  const tokenRegex =
    /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\$[^$\n]+?\$|\\\([^)\n]+?\\\)|`[^`\n]+?`|\*\*[^*\n]+?\*\*)/g;

  const nodes: React.ReactNode[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let partIdx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIdx) {
      nodes.push(text.slice(lastIdx, match.index));
    }

    const token = match[0];
    const key = `${keyPrefix}-${partIdx++}`;

    if (
      (token.startsWith("$$") && token.endsWith("$$")) ||
      (token.startsWith("\\[") && token.endsWith("\\]"))
    ) {
      const inner = token.slice(2, -2);
      const html = renderKatexHtml(inner, true);
      nodes.push(
        <span
          key={key}
          className="block my-1.5"
          // Safe: KaTeX renderToString with trust: false generates sanitized math markup
          dangerouslySetInnerHTML={{ __html: html }}
        />
      );
    } else if (token.startsWith("$") && token.endsWith("$")) {
      const inner = token.slice(1, -1);
      const html = renderKatexHtml(inner, false);
      nodes.push(
        <span
          key={key}
          className="inline-block align-middle mx-0.5"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      );
    } else if (token.startsWith("\\(") && token.endsWith("\\)")) {
      const inner = token.slice(2, -2);
      const html = renderKatexHtml(inner, false);
      nodes.push(
        <span
          key={key}
          className="inline-block align-middle mx-0.5"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push(
        <code
          key={key}
          className="rounded bg-slate-800/90 px-1.5 py-0.5 font-mono text-[0.85em] text-sky-300 border border-slate-700/60"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("**") && token.endsWith("**")) {
      nodes.push(
        <strong key={key} className="font-semibold text-white">
          {token.slice(2, -2)}
        </strong>
      );
    } else {
      nodes.push(token);
    }

    lastIdx = match.index + token.length;
  }

  if (lastIdx < text.length) {
    nodes.push(text.slice(lastIdx));
  }

  return nodes;
}

export const MathMarkdown: React.FC<MathMarkdownProps> = React.memo(
  ({ content }) => {
    const codeBlockRegex = /```([a-zA-Z0-9_+-]*)\n([\s\S]*?)```/g;
    const segments: React.ReactNode[] = [];
    let lastIndex = 0;
    let match: RegExpExecArray | null;
    let blockIdx = 0;

    while ((match = codeBlockRegex.exec(content)) !== null) {
      if (match.index > lastIndex) {
        const textChunk = content.slice(lastIndex, match.index);
        segments.push(
          <div key={`txt-${blockIdx}`} className="whitespace-pre-wrap break-words">
            {renderInlineSegments(textChunk, `seg-${blockIdx}`)}
          </div>
        );
      }

      segments.push(
        <CodeBlock
          key={`code-${blockIdx}`}
          language={match[1]}
          code={match[2].replace(/\n$/, "")}
        />
      );
      blockIdx++;
      lastIndex = match.index + match[0].length;
    }

    if (lastIndex < content.length) {
      const remaining = content.slice(lastIndex);
      segments.push(
        <div key={`txt-end-${blockIdx}`} className="whitespace-pre-wrap break-words">
          {renderInlineSegments(remaining, `seg-end-${blockIdx}`)}
        </div>
      );
    }

    return <div className="space-y-1.5 text-sm leading-relaxed">{segments}</div>;
  }
);

MathMarkdown.displayName = "MathMarkdown";
