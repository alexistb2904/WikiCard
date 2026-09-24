export function BrandMark({ compact = false }: { compact?: boolean }) {
  return <span className={`wikicard-logo-mark ${compact ? "is-compact" : ""}`} aria-hidden="true">
    <span className="wikicard-logo-back"/>
    <span className="wikicard-logo-front"><b>W</b><i>+</i></span>
  </span>;
}
