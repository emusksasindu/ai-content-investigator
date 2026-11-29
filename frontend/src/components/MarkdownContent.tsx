import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

type MarkdownContentProps = {
  children: string;
  className?: string;
  inline?: boolean;
};

export function MarkdownContent({ children, className = "", inline = false }: MarkdownContentProps) {
  if (!children?.trim()) return null;

  if (inline) {
    return (
      <span className={`markdown markdown-inline ${className}`.trim()}>
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          allowedElements={["strong", "em", "del", "code", "a", "text", "br"]}
          unwrapDisallowed
          components={{
            a: ({ href, children: linkChildren }) => (
              <a href={href} target="_blank" rel="noreferrer">
                {linkChildren}
              </a>
            ),
          }}
        >
          {children}
        </ReactMarkdown>
      </span>
    );
  }

  return (
    <div className={`markdown ${className}`.trim()}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href, children: linkChildren }) => (
            <a href={href} target="_blank" rel="noreferrer">
              {linkChildren}
            </a>
          ),
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}

export function AttributeValue({ value }: { value: string }) {
  const useBlock = /\n\n|^#|^\s*[-*] |\|.+\|/m.test(value);
  return <MarkdownContent inline={!useBlock}>{value}</MarkdownContent>;
}
