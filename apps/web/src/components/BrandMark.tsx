export function BrandMark({ compact = false }: { compact?: boolean }) {
  return <span className={`wikicard-logo-mark ${compact ? "is-compact" : ""}`} aria-hidden="true"><img src="/brand-icon.svg" alt="" width="48" height="48" /></span>;
}
