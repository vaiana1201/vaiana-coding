import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { openUrl } from "@tauri-apps/plugin-opener";

/** Agent answers rendered as Markdown (bold, lists, tables, code). */
export function Markdown({ text }: { text: string }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={{
        p: ({ children }) => <p className="my-1.5 first:mt-0 last:mb-0">{children}</p>,
        strong: ({ children }) => <strong className="font-semibold text-zinc-50">{children}</strong>,
        em: ({ children }) => <em className="italic">{children}</em>,
        ul: ({ children }) => <ul className="my-1.5 list-disc space-y-0.5 pl-5">{children}</ul>,
        ol: ({ children }) => <ol className="my-1.5 list-decimal space-y-0.5 pl-5">{children}</ol>,
        li: ({ children }) => <li className="marker:text-zinc-500">{children}</li>,
        h1: ({ children }) => <h3 className="mb-1 mt-3 text-sm font-semibold text-zinc-50">{children}</h3>,
        h2: ({ children }) => <h3 className="mb-1 mt-3 text-sm font-semibold text-zinc-50">{children}</h3>,
        h3: ({ children }) => <h4 className="mb-1 mt-2.5 text-[13px] font-semibold text-zinc-100">{children}</h4>,
        h4: ({ children }) => <h4 className="mb-1 mt-2 text-[13px] font-semibold text-zinc-100">{children}</h4>,
        blockquote: ({ children }) => (
          <blockquote className="my-1.5 border-l-2 border-emerald-500/40 pl-3 text-zinc-400">{children}</blockquote>
        ),
        hr: () => <hr className="my-2 border-white/10" />,
        a: ({ href, children }) => (
          <button
            onClick={() => href && openUrl(href).catch(() => {})}
            className="text-emerald-300 underline decoration-emerald-300/40 hover:decoration-emerald-300"
          >
            {children}
          </button>
        ),
        code: ({ className, children }) => {
          const block = /language-/.test(className ?? "") || String(children).includes("\n");
          return block ? (
            <code className="block whitespace-pre overflow-x-auto rounded-md bg-black/40 p-2 font-mono text-[11.5px] text-zinc-200">
              {children}
            </code>
          ) : (
            <code className="rounded bg-white/[0.08] px-1 py-0.5 font-mono text-[12px] text-emerald-200">{children}</code>
          );
        },
        pre: ({ children }) => <pre className="my-1.5">{children}</pre>,
        table: ({ children }) => (
          <div className="my-2 overflow-x-auto">
            <table className="w-full border-collapse text-[12px]">{children}</table>
          </div>
        ),
        th: ({ children }) => (
          <th className="border-b border-white/15 px-2 py-1 text-left font-semibold text-zinc-100">{children}</th>
        ),
        td: ({ children }) => <td className="border-b border-white/[0.06] px-2 py-1 align-top">{children}</td>,
      }}
    >
      {text}
    </ReactMarkdown>
  );
}
