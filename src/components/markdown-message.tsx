import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { markdownOptions } from "@/lib/markdown-config";
import { splitSeverity, type Severity } from "@/lib/severity";

type Props = React.HTMLAttributes<HTMLElement> & { node?: unknown };
/** react-markdown passes its syntax-tree `node` to every component; it must not reach the DOM. */
const rest = ({ node: _node, ...props }: Props) => (void _node, props);

const SEVERITY_STYLE: Record<Severity, string> = {
  high: "bg-danger-soft text-danger-text",
  medium: "bg-warning-soft text-warning-text",
  low: "bg-success-soft text-success-text",
};

/** A gap heading "1. Title (Severity: High)" becomes the title plus a coloured pill. Other headings are unchanged. */
function GapHeading(p: Props) {
  const { children, ...props } = rest(p);
  const text = typeof children === "string" ? children : Array.isArray(children) && children.every((c) => typeof c === "string") ? children.join("") : null;
  const split = text === null ? null : splitSeverity(text);
  return (
    <h3 className="mt-4 mb-1 flex flex-wrap items-center gap-2 text-sm font-semibold first:mt-0" {...props}>
      {split?.severity ? split.title : children}
      {split?.severity && (
        <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${SEVERITY_STYLE[split.severity]}`}>
          {split.severity[0].toUpperCase() + split.severity.slice(1)} severity
        </span>
      )}
    </h3>
  );
}

// Tailwind classes per element (no typography plugin). Safety settings are in markdown-config.ts.
const components: Components = {
  h1: (p) => <h2 className="mt-4 mb-2 text-base font-semibold first:mt-0" {...rest(p)} />,
  h2: (p) => <h2 className="mt-5 mb-2 text-base font-semibold first:mt-0" {...rest(p)} />,
  h3: GapHeading,
  h4: (p) => <h4 className="mt-3 mb-1 text-sm font-semibold first:mt-0" {...rest(p)} />,
  p: (p) => <p className="my-2 leading-relaxed first:mt-0 last:mb-0" {...rest(p)} />,
  ul: (p) => <ul className="my-2 list-disc space-y-1 pl-5" {...rest(p)} />,
  ol: (p) => <ol className="my-2 list-decimal space-y-1 pl-5" {...rest(p)} />,
  blockquote: (p) => (
    <blockquote className="my-2 border-l-2 border-accent pl-3 italic text-muted" {...rest(p)} />
  ),
  // Inline code gets a chip background; inside a code block (pre) the block's background is used instead.
  code: ({ className, ...p }) => (
    <code className={`${className ?? ""} rounded bg-accent-soft px-1 py-0.5 font-mono text-[0.85em]`} {...rest(p)} />
  ),
  pre: (p) => (
    <pre
      className="my-2 overflow-x-auto rounded-lg bg-accent-soft p-3 font-mono text-xs [&_code]:bg-transparent [&_code]:p-0 [&_code]:text-[1em]"
      {...rest(p)}
    />
  ),
  hr: () => <hr className="my-4 border-line" />,
  table: (p) => (
    <div className="my-2 overflow-x-auto">
      <table className="w-full border-collapse text-left text-xs" {...rest(p)} />
    </div>
  ),
  th: (p) => <th className="border-b border-line px-2 py-1 font-semibold" {...rest(p)} />,
  td: (p) => <td className="border-b border-line px-2 py-1" {...rest(p)} />,
};

/** The reviewer's reply as formatted text. Only for assistant messages: the user's own text stays plain. */
export function MarkdownMessage({ children }: { children: string }) {
  return (
    <Markdown {...markdownOptions} remarkPlugins={[remarkGfm]} components={components}>
      {children}
    </Markdown>
  );
}
