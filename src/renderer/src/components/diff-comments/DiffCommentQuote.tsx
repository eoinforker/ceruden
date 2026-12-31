export function DiffCommentQuote({ quote }: { quote?: string }): React.JSX.Element | null {
  if (!quote) {
    return null
  }
  return (
    <div className="ceruden-diff-comment-quote">
      <div className="ceruden-diff-comment-quote-text">{quote}</div>
    </div>
  )
}
