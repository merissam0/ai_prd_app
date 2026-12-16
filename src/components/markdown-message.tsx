import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { markdownOptions } from "@/lib/markdown-config";

type Props = React.HTMLAttributes<HTMLElement> & { node?: unknown };
/** react-markdown passes its syntax-tree `node` to every component; it must not reach the DOM. */
const rest = ({ node: _node, ...props }: Props) => (void _node, props);

// Tailwind classes per element (no typography plugin). Safety settings are in markdown-config.ts.
const components: Components = {
  h1: (p) => <h2 className="mt-4 mb-2 text-base font-semibold first:mt-0" {...rest(p)} />,
  h2: (p) => <h2 className="mt-5 mb-2 text-base font-semibold first:mt-0" {...rest(p)} />,
  h3: (p) => <h3 className="mt-4 mb-1 text-sm font-semibold first:mt-0" {...rest(p)} />,
  h4: (p) => <h4 className="mt-3 mb-1 text-sm font-semibold first:mt-0" {...rest(p)} />,
  p: (p) => <p className="my-2 leading-relaxed first:mt-0 last:mb-0" {...rest(p)} />,
  ul: (p) => <ul className="my-2 list-disc space-y-1 pl-5" {...rest(p)} />,
  ol: (p) => <ol className="my-2 list-decimal space-y-1 pl-5" {...rest(p)} />,
  blockquote: (p) => (
    <blockquote className="my-2 border-l-2 border-zinc-300 pl-3 italic text-zinc-600 dark:border-zinc-600 dark:text-zinc-400" {...rest(p)} />
  ),
  // Inline code gets a chip background; inside a code block (pre) the block's background is used instead.
  code: ({ className, ...p }) => (
    <code className={`${className ?? ""} rounded bg-zinc-100 px-1 py-0.5 font-mono text-[0.85em] dark:bg-zinc-800`} {...rest(p)} />
  ),
  pre: (p) => (
    <pre
      className="my-2 overflow-x-auto rounded-md bg-zinc-100 p-3 font-mono text-xs dark:bg-zinc-800 [&_code]:bg-transparent [&_code]:p-0 [&_code]:text-[1em]"
      {...rest(p)}
    />
  ),
  hr: () => <hr className="my-4 border-zinc-200 dark:border-zinc-800" />,
  table: (p) => (
    <div className="my-2 overflow-x-auto">
      <table className="w-full border-collapse text-left text-xs" {...rest(p)} />
    </div>
  ),
  th: (p) => <th className="border-b border-zinc-300 px-2 py-1 font-semibold dark:border-zinc-700" {...rest(p)} />,
  td: (p) => <td className="border-b border-zinc-200 px-2 py-1 dark:border-zinc-800" {...rest(p)} />,
};

/** The reviewer's reply as formatted text. Only for assistant messages: the user's own text stays plain. */
export function MarkdownMessage({ children }: { children: string }) {
  return (
    <Markdown {...markdownOptions} remarkPlugins={[remarkGfm]} components={components}>
      {children}
    </Markdown>
  );
}
