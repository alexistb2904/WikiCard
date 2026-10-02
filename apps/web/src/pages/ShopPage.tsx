import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Boxes, Coins, Gauge, Package, RefreshCw, Sparkles } from "lucide-react";
import { useMemo, useState } from "react";
import { PackPreviewCard } from "../components/PackPreviewCard";
import { Button, Panel } from "../components/ui";
import { api, idempotencyKey } from "../lib/api";

type DropRates = Record<"BASIC" | "COMMON" | "ULTRA_COMMON" | "RARE" | "ULTRA_RARE" | "LEGENDARY" | "MYTHIC", number>;

interface ShopPack {
	sku: string;
	packKey: string;
	name: string;
	description: string;
	price: number;
	purchaseLimit24h: number;
	maxPerPurchase: number;
	cardsPerPack: number;
	dropRates: DropRates;
	featured: boolean;
	owned: number;
	purchased24h: number;
	remaining24h: number;
}

interface ShopConsumable {
	sku: string;
	key: string;
	name: string;
	description: string;
	price: number;
	effect: "REFILL_STANDARD_PACKS";
	currentPacks: number;
	capacity: number;
	missingPacks: number;
	available: boolean;
}

interface ShopUpgrade {
	sku: string;
	key: string;
	name: string;
	description: string;
	effect: "PACK_STORAGE_ADD" | "PACK_REGEN_PERCENT";
	level: number;
	maxLevel: number;
	currentValue: number;
	nextLevel: { level: number; price: number; value: number } | null;
}

interface ShopState {
	balance: string;
	effects: { storageBonus: number; regenReductionPercent: number };
	packs: ShopPack[];
	upgrades: ShopUpgrade[];
	consumables: ShopConsumable[];
}

function rarePlus(rates: DropRates) {
	return rates.RARE + rates.ULTRA_RARE + rates.LEGENDARY + rates.MYTHIC;
}

const creditFormat = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
const chanceFormat = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function ShopPage() {
	const queryClient = useQueryClient();
	const [quantities, setQuantities] = useState<Record<string, number>>({});
	const shop = useQuery({ queryKey: ["shop"], queryFn: () => api<ShopState>("/shop"), staleTime: 15_000 });
	const purchase = useMutation({
		mutationFn: ({ sku, quantity }: { sku: string; quantity: number }) =>
			api<ShopState>("/shop/purchase", {
				method: "POST",
				headers: { "idempotency-key": idempotencyKey() },
				body: JSON.stringify({ sku, quantity }),
			}),
		onSuccess: async (data) => {
			queryClient.setQueryData(["shop"], data);
			await Promise.all([queryClient.invalidateQueries({ queryKey: ["packs"] }), queryClient.invalidateQueries({ queryKey: ["me"] })]);
		},
	});
	const data = shop.data;
	const balance = useMemo(() => Number(data?.balance ?? 0), [data?.balance]);

	if (shop.isPending)
		return (
			<div className="page shop-page">
				<Panel>Chargement de la boutique…</Panel>
			</div>
		);
	if (shop.isError || !data)
		return (
			<div className="page shop-page">
				<Panel>
					<p className="form-error">{shop.error?.message ?? "Impossible de charger la boutique."}</p>
					<Button onClick={() => shop.refetch()}>Réessayer</Button>
				</Panel>
			</div>
		);

	return (
		<div className="page shop-page">
			<header className="shop-header">
				<div>
					<span className="eyebrow">WIKICARD / LE COMPTOIR</span>
					<h1>Boutique</h1>
					<p>Des tirages à collectionner et des améliorations pour aller plus loin.</p>
				</div>
				<div className="shop-balance" aria-label={data.balance + " crédits disponibles"}>
					<span className="shop-balance-label">VOTRE SOLDE</span>
					<div>
						<Coins size={24} />
						<strong>{creditFormat.format(balance)}</strong>
						<span>C</span>
					</div>
					<small>Crédits gagnés en jeu</small>
				</div>
			</header>

			<section className="shop-section shop-packs-section" aria-labelledby="shop-packs-title">
				<div className="shop-section-head">
					<div>
						<span className="eyebrow">01 / ÉDITIONS</span>
						<h2 id="shop-packs-title">Choisis ton pack</h2>
						<p>Deux façons de tenter ta chance, chacune avec ses propres probabilités.</p>
					</div>
					<span className="shop-section-index">{String(data.packs.length).padStart(2, "0")} PACKS</span>
				</div>
				<div className="shop-pack-grid">
					{data.packs.map((pack, index) => {
						const maxQuantity = Math.max(0, Math.min(pack.maxPerPurchase, pack.remaining24h));
						const quantity = Math.min(quantities[pack.sku] ?? 1, Math.max(1, maxQuantity));
						const total = pack.price * quantity;
						const disabled = maxQuantity === 0 || balance < total || purchase.isPending;
						const edition = pack.packKey.toLowerCase();
						return (
							<Panel className={"shop-pack-card shop-edition-" + edition + (pack.featured ? " featured" : "")} key={pack.sku}>
								<div className="shop-pack-card-top">
									<span>ÉDITION {String(index + 1).padStart(2, "0")}</span>
									{pack.featured ? (
										<span className="shop-featured">
											<Sparkles size={13} /> NOTRE SÉLECTION
										</span>
									) : (
										<span className="shop-pack-owned">{pack.owned} en réserve</span>
									)}
								</div>
								<div className="shop-pack-main">
									<div className="shop-pack-art" aria-hidden="true">
										<div className="shop-pack-art-ring" />
										<div className="shop-pack-art-back">
											<PackPreviewCard packKey={pack.packKey} cards={pack.cardsPerPack} />
										</div>
										<div className="shop-pack-art-front">
											<PackPreviewCard packKey={pack.packKey} cards={pack.cardsPerPack} />
										</div>
										<span>WIKICARD / {pack.packKey}</span>
									</div>
									<div className="shop-pack-copy">
										<span className="shop-pack-category">PACK SPÉCIAL</span>
										<h3>{pack.name}</h3>
										<p>{pack.description}</p>
										<div className="shop-pack-highlights">
											<div>
												<strong>{chanceFormat.format(rarePlus(pack.dropRates))} %</strong>
												<span>Rare ou mieux</span>
											</div>
											<div>
												<strong>{pack.cardsPerPack}</strong>
												<span>Cartes par pack</span>
											</div>
										</div>
										<div className="shop-pack-availability">
											<Package size={14} />
											<span>{pack.owned} dans ta réserve</span>
											<i />
											<span>
												{pack.remaining24h} / {pack.purchaseLimit24h} achats restants aujourd’hui
											</span>
										</div>
									</div>
								</div>
								<div className="shop-pack-purchase">
									<div className="shop-pack-price">
										<span>PRIX UNITAIRE</span>
										<strong>
											<Coins size={19} /> {creditFormat.format(pack.price)} <small>C</small>
										</strong>
										{quantity > 1 && <em>Total : {creditFormat.format(total)} C</em>}
									</div>
									<div className="shop-buy-row">
										{maxQuantity > 1 && (
											<label>
												Quantité
												<select
													aria-label={`Quantité de ${pack.name}`}
													value={quantity}
													onChange={(event) => setQuantities((current) => ({ ...current, [pack.sku]: Number(event.target.value) }))}>
													{Array.from({ length: maxQuantity }, (_, optionIndex) => optionIndex + 1).map((value) => (
														<option key={value}>{value}</option>
													))}
												</select>
											</label>
										)}
										<Button
											disabled={disabled}
											onClick={() => purchase.mutate({ sku: pack.sku, quantity })}
											aria-label={`Acheter ${quantity} ${pack.name} pour ${creditFormat.format(total)} crédits`}>
											{maxQuantity === 0 ? "Limite atteinte" : balance < total ? "Solde insuffisant" : purchase.isPending ? "Achat en cours…" : "Acheter"}{" "}
											<ArrowRight size={17} />
										</Button>
									</div>
								</div>
							</Panel>
						);
					})}
				</div>
			</section>

			<section className="shop-section shop-upgrades-section" aria-labelledby="shop-upgrades-title">
				<div className="shop-section-head">
					<div>
						<span className="eyebrow">02 / PROGRESSION</span>
						<h2 id="shop-upgrades-title">Améliore ta réserve</h2>
						<p>Des avantages permanents pour tes prochains tirages.</p>
					</div>
					<span className="shop-section-index">{String(data.upgrades.length).padStart(2, "0")} AMÉLIORATIONS</span>
				</div>
				<div className="shop-upgrade-grid">
					{data.upgrades.map((upgrade) => {
						const storage = upgrade.effect === "PACK_STORAGE_ADD";
						const next = upgrade.nextLevel;
						return (
							<Panel className="shop-upgrade-card" key={upgrade.sku}>
								<div className="shop-upgrade-icon">{storage ? <Boxes size={24} /> : <Gauge size={24} />}</div>
								<div className="shop-upgrade-copy">
									<span className="shop-level">AMÉLIORATION PERMANENTE</span>
									<h3>{upgrade.name}</h3>
									<p>{upgrade.description}</p>
									<div className="shop-upgrade-progress-head">
										<span>PROGRESSION</span>
										<strong>
											NIVEAU {upgrade.level} / {upgrade.maxLevel}
										</strong>
									</div>
									<div
										className="shop-upgrade-progress"
										role="progressbar"
										aria-label={`Niveau de ${upgrade.name}`}
										aria-valuemin={0}
										aria-valuemax={upgrade.maxLevel}
										aria-valuenow={upgrade.level}>
										{Array.from({ length: upgrade.maxLevel }, (_, levelIndex) => (
											<span key={levelIndex} className={levelIndex < upgrade.level ? "is-filled" : ""} />
										))}
									</div>
									<div className="shop-upgrade-values">
										<div>
											<span>ACTUEL</span>
											<strong>{storage ? "+" + upgrade.currentValue + " packs" : "−" + upgrade.currentValue + "% de temps"}</strong>
										</div>
										<div>
											<span>PROCHAIN NIVEAU</span>
											<strong>{next ? (storage ? "+" + next.value + " packs" : "−" + next.value + "% de temps") : "Maximum atteint"}</strong>
										</div>
									</div>
									<div className="shop-upgrade-purchase">
										{next ? (
											<>
												<span>
													<Coins size={16} /> {creditFormat.format(next.price)} C
												</span>
												<Button disabled={balance < next.price || purchase.isPending} onClick={() => purchase.mutate({ sku: upgrade.sku, quantity: 1 })}>
													{balance < next.price ? "Solde insuffisant" : "Améliorer"} <ArrowRight size={16} />
												</Button>
											</>
										) : (
											<span className="shop-maxed">NIVEAU MAXIMUM ATTEINT</span>
										)}
									</div>
								</div>
							</Panel>
						);
					})}
				</div>
			</section>

			{data.consumables.length > 0 && (
				<section className="shop-section shop-services-section" aria-labelledby="shop-services-title">
					<div className="shop-section-head">
						<div>
							<span className="eyebrow">03 / SERVICES</span>
							<h2 id="shop-services-title">Recharge ta réserve</h2>
							<p>Un raccourci coûteux pour repartir immédiatement avec ta capacité maximale de packs standards.</p>
						</div>
						<span className="shop-section-index">{String(data.consumables.length).padStart(2, "0")} SERVICE</span>
					</div>
					<div className="shop-upgrade-grid">
						{data.consumables.map((item) => {
							const disabled = !item.available || balance < item.price || purchase.isPending;
							return (
								<Panel className="shop-upgrade-card" key={item.sku}>
									<div className="shop-upgrade-icon">
										<RefreshCw size={24} />
									</div>
									<div className="shop-upgrade-copy">
										<span className="shop-level">SERVICE INSTANTANÉ</span>
										<h3>{item.name}</h3>
										<p>{item.description}</p>
										<div className="shop-upgrade-values">
											<div>
												<span>RÉSERVE ACTUELLE</span>
												<strong>
													{item.currentPacks} / {item.capacity} packs
												</strong>
											</div>
											<div>
												<span>APRÈS ACHAT</span>
												<strong>{item.available ? item.capacity + " packs (+" + item.missingPacks + ")" : "Réserve déjà pleine"}</strong>
											</div>
										</div>
										<div className="shop-upgrade-purchase">
											<span>
												<Coins size={16} /> {creditFormat.format(item.price)} C
											</span>
											<Button disabled={disabled} onClick={() => purchase.mutate({ sku: item.sku, quantity: 1 })}>
												{!item.available ? "Réserve pleine" : balance < item.price ? "Solde insuffisant" : purchase.isPending ? "Achat en cours…" : "Recharger"}{" "}
												<ArrowRight size={16} />
											</Button>
										</div>
									</div>
								</Panel>
							);
						})}
					</div>
				</section>
			)}

			{purchase.isError && <p className="form-error shop-error">{purchase.error.message}</p>}
			<p className="shop-footnote">Tous les achats utilisent uniquement les crédits gagnés dans WikiCard. Aucun achat en argent réel.</p>
		</div>
	);
}
