interface BrandMarkProps {
	compact?: boolean;
	wordmark?: boolean;
}

export function BrandMark({ compact = false, wordmark = false }: BrandMarkProps) {
	const className = ["wikicard-logo-mark", compact ? "is-compact" : "", wordmark ? "is-wordmark" : ""].filter(Boolean).join(" ");
	return (
		<span className={className} aria-hidden="true">
			<img src={wordmark ? "/brand-logo.png" : "/brand-icon.png"} alt="" width={wordmark ? 640 : 512} height={wordmark ? 548 : 512} />
		</span>
	);
}
