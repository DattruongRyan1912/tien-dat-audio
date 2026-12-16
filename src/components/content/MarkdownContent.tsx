import ReactMarkdown from 'react-markdown'
import rehypeSanitize from 'rehype-sanitize'
import rehypeSlug from 'rehype-slug'
import remarkGfm from 'remark-gfm'
import { normalizeMarkdownMath } from '@/lib/markdown'

export default function MarkdownContent({ markdown, className = '' }: { markdown: string; className?: string }) {
  const normalized = normalizeMarkdownMath(markdown)
  return <div className={`sonic-prose ${className}`}>
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      rehypePlugins={[rehypeSlug, rehypeSanitize]}
      components={{
        table: ({ children, ...props }) => (
          <div className="my-5 max-w-full overflow-x-auto">
            <table {...props}>{children}</table>
          </div>
        ),
      }}
    >
      {normalized}
    </ReactMarkdown>
  </div>
}
