import { packArtworkFor } from "../lib/pack-assets";

type PackPreviewCardProps = {
	packKey: string;
	cards: number;
};

export function PackPreviewCard({ packKey }: PackPreviewCardProps) {
	const artwork = packArtworkFor(packKey);

	return <img className="pack-preview-card" src={artwork.original} alt="" aria-hidden="true" draggable={false} decoding="async" />;
}
