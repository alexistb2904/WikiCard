export function PackVisual({ cards = 5, action = "OUVRIR", compact = false, torn = false }: {
  cards?: number;
  action?: string;
  compact?: boolean;
  torn?: boolean;
}) {
  return <span className={["pack-visual", compact ? "is-compact" : "", torn ? "is-torn" : ""].filter(Boolean).join(" ")} aria-hidden="true">
    <span className="pack-visual-grain"/>
    <span className="pack-visual-top"><span>FR / 01</span><span>WIKI ARCHIVE</span></span>
    <span className="pack-visual-center">
      <b>W</b>
      <strong>WIKICARD</strong>
      <small>ENCYCLOPEDIA CARDS</small>
    </span>
    <span className="pack-visual-foot">
      <span>{cards} CARTE{cards > 1 ? "S" : ""}</span>
      <em>{action}</em>
    </span>
  </span>;
}
