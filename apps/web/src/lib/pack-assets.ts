export type PackArtwork = {
	slug: string;
	original: string;
};

function artwork(slug: string): PackArtwork {
	return { slug, original: `/packs/${slug}.webp` };
}

const PACK_ARTWORK: Record<string, PackArtwork> = {
	STANDARD: artwork("booster-pack-vert"),
	LUCKY: artwork("pack-chanceux-bleu"),
	ELITE: artwork("booster-elite-violet"),
};

export function packArtworkFor(packKey?: string | null): PackArtwork {
	return PACK_ARTWORK[packKey?.toUpperCase() ?? "STANDARD"] ?? PACK_ARTWORK.STANDARD!;
}
