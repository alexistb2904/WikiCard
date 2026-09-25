import { motion } from "framer-motion";
import { PackPreviewCard } from "./PackPreviewCard";

export function PackVisual({
	cards = 5,
	action = "OUVRIR",
	compact = false,
	torn = false,
	layoutId,
	packKey,
}: {
	cards?: number;
	action?: string;
	compact?: boolean;
	torn?: boolean;
	layoutId?: string;
	packKey?: string;
}) {
	return (
		<motion.span
			className={["pack-visual", packKey ? "pack-visual-as-card" : "", compact ? "is-compact" : "", torn ? "is-torn" : ""].filter(Boolean).join(" ")}
			aria-hidden="true"
			{...(layoutId ? { layoutId } : {})}
			transition={{ layout: { type: "spring", stiffness: 330, damping: 34, mass: 0.82 } }}>
			{packKey ? (
				<PackPreviewCard packKey={packKey} cards={cards} />
			) : (
				<>
					<span className="pack-visual-grain" />
					<span className="pack-visual-crimp pack-visual-crimp-top" />
					<span className="pack-visual-top">
						<span>FR / 01</span>
						<span>WIKI ARCHIVE</span>
					</span>
					<span className="pack-visual-center">
						<span className="pack-visual-monogram">W</span>
						<strong>WIKICARD</strong>
						<small>DÉCOUVRE LE MONDE</small>
					</span>
					<span className="pack-visual-foot">
						<span>
							{cards} CARTE{cards > 1 ? "S" : ""}
						</span>
						{/* <em>{action}</em> */}
					</span>
					<span className="pack-visual-crimp pack-visual-crimp-bottom" />
				</>
			)}
		</motion.span>
	);
}
