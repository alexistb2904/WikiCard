import { prisma } from "../lib/prisma.js";
import { invalidateLibraryCache } from "./catalog-cache.service.js";

export interface CardPurgeResult {
	definitions: number;
	instances: number;
	deckCards: number;
	auctions: number;
	packCards: number;
}

export async function purgeCardDefinitions(cardDefinitionIds?: string[]): Promise<CardPurgeResult> {
	const ids = cardDefinitionIds?.filter(Boolean);
	const scoped = Boolean(ids?.length);

	const result = await prisma.$transaction(async (tx) => {
		const definitionWhere = scoped ? { id: { in: ids! } } : {};
		const instanceWhere = scoped ? { cardDefinitionId: { in: ids! } } : {};
		const dependentInstanceWhere = scoped ? { cardInstance: { cardDefinitionId: { in: ids! } } } : {};
		const packWhere = scoped ? { cardDefinitionId: { in: ids! } } : {};

		const definitions = await tx.cardDefinition.count({ where: definitionWhere });
		if (!definitions) return { definitions: 0, instances: 0, deckCards: 0, auctions: 0, packCards: 0 };

		const deckCards = await tx.deckCard.deleteMany({ where: dependentInstanceWhere });
		const auctions = await tx.auction.deleteMany({ where: dependentInstanceWhere });
		const packCards = await tx.packOpeningCard.deleteMany({ where: packWhere });
		const instances = await tx.cardInstance.deleteMany({ where: instanceWhere });
		const removedDefinitions = await tx.cardDefinition.deleteMany({ where: definitionWhere });

		return {
			definitions: removedDefinitions.count,
			instances: instances.count,
			deckCards: deckCards.count,
			auctions: auctions.count,
			packCards: packCards.count,
		};
	});
	if (result.definitions > 0) await invalidateLibraryCache();
	return result;
}
