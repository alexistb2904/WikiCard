export type Rarity = "BASIC" | "COMMON" | "ULTRA_COMMON" | "RARE" | "ULTRA_RARE" | "LEGENDARY" | "MYTHIC";
export interface Article {
	id: string;
	title: string;
	articleType?: string | null;
	description?: string | null;
	imageUrl?: string | null;
	imageOverrideUrl?: string | null;
	url: string;
	tags: string[];
	avgDailyViews90d: number;
	avgDailyViews365d: number;
}
export interface CardDefinition {
	id: string;
	rarity: Rarity;
	rarityScore?: number;
	rarityFactors?: Record<string, number>;
	attack: number;
	defense: number;
	power: number;
	baseValue: string;
	marketValue: string;
	imageOverrideUrl?: string | null;
	article: Article;
	_count?: { instances: number };
}
export interface CardInstance {
	id: string;
	serialNumber: string;
	status: string;
	favorite: boolean;
	definition: CardDefinition;
}
export interface PackOpening {
	id: string;
	packKey?: string;
	bestRarity: Rarity;
	cards: Array<{ id: string; position: number; rarity: Rarity; cardInstanceId: string; definition: CardDefinition }>;
}
