import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Boxes, Coins, Gauge, Package, Sparkles } from "lucide-react";
import { useMemo, useState } from "react";
import { PackVisual } from "../components/PackVisual";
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
}

function rarePlus(rates: DropRates) {
	return rates.RARE + rates.ULTRA_RARE + rates.LEGENDARY + rates.MYTHIC;
}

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
			await Promise.all([
				queryClient.invalidateQueries({ queryKey: ["packs"] }),
				queryClient.invalidateQueries({ queryKey: ["me"] }),
			]);
		},
	});
	const data = shop.data;
	const balance = useMemo(() => Number(data?.balance ?? 0), [data?.balance]);

	if (shop.isPending) return <div className="page shop-page"><Panel>Chargement de la boutique…</Panel></div>;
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
					<span className="eyebrow">BOUTIQUE / CRÉDITS IN-GAME</span>
					<h1>Boutique</h1>
					<p>Transforme tes crédits en packs spéciaux ou en améliorations permanentes.</p>
				</div>
				<div className="shop-balance" aria-label={data.balance + " crédits disponibles"}>
					<Coins size={18} />
					<strong>{data.balance}</strong>
					<span>C</span>
				</div>
			</header>

			<section className="shop-section">
				<div className="shop-section-head">
					<div>
						<span className="eyebrow">PACKS</span>
						<h2>Choisis ton tirage</h2>
					</div>
					<Package size={21} />
				</div>
				<div className="shop-pack-grid">
					{data.packs.map((pack) => {
						const maxQuantity = Math.max(0, Math.min(pack.maxPerPurchase, pack.remaining24h));
						const quantity = Math.min(quantities[pack.sku] ?? 1, Math.max(1, maxQuantity));
						const total = pack.price * quantity;
						const disabled = maxQuantity === 0 || balance < total || purchase.isPending;
						return (
							<Panel className={"shop-pack-card" + (pack.featured ? " featured" : "")} key={pack.sku}>
								<div className={"shop-pack-art pack-kind-" + pack.packKey.toLowerCase()}>
									<PackVisual cards={pack.cardsPerPack} compact />
									{pack.featured && <span className="shop-featured"><Sparkles size={12} /> RECOMMANDÉ</span>}
								</div>
								<div className="shop-pack-copy">
									<div className="shop-title-line">
										<div>
											<h3>{pack.name}</h3>
											<p>{pack.description}</p>
										</div>
										<strong>{pack.owned} en stock</strong>
									</div>
									<div className="shop-pack-stats">
										<span><Sparkles size={13} /><b>{rarePlus(pack.dropRates).toFixed(2)} %</b> rare ou mieux</span>
										<span><Package size={13} /><b>{pack.cardsPerPack}</b> cartes</span>
										<span><Gauge size={13} /><b>{pack.remaining24h}</b> / {pack.purchaseLimit24h} restant sur 24 h</span>
									</div>
									<div className="shop-buy-row">
										{maxQuantity > 1 && (
											<label>
												Qté
												<select
													value={quantity}
													onChange={(event) => setQuantities((current) => ({ ...current, [pack.sku]: Number(event.target.value) }))}>
													{Array.from({ length: maxQuantity }, (_, index) => index + 1).map((value) => <option key={value}>{value}</option>)}
												</select>
											</label>
										)}
										<Button disabled={disabled} onClick={() => purchase.mutate({ sku: pack.sku, quantity })}>
											<Coins size={15} /> {total} C <ArrowRight size={15} />
										</Button>
									</div>
								</div>
							</Panel>
						);
					})}
				</div>
			</section>

			<section className="shop-section">
				<div className="shop-section-head">
					<div>
						<span className="eyebrow">AMÉLIORATIONS</span>
						<h2>Améliore ta réserve</h2>
					</div>
					<Boxes size={21} />
				</div>
				<div className="shop-upgrade-grid">
					{data.upgrades.map((upgrade) => {
						const storage = upgrade.effect === "PACK_STORAGE_ADD";
						const next = upgrade.nextLevel;
						return (
							<Panel className="shop-upgrade-card" key={upgrade.sku}>
								<div className="shop-upgrade-icon">{storage ? <Boxes size={20} /> : <Gauge size={20} />}</div>
								<div className="shop-upgrade-copy">
									<span className="shop-level">NIV. {upgrade.level} / {upgrade.maxLevel}</span>
									<h3>{upgrade.name}</h3>
									<p>{upgrade.description}</p>
									<div className="shop-effect">
										<span>Actuel</span>
										<strong>{storage ? "+" + upgrade.currentValue + " packs" : "−" + upgrade.currentValue + "% de temps"}</strong>
									</div>
									{next ? (
										<>
											<div className="shop-effect next">
												<span>Prochain niveau</span>
												<strong>{storage ? "+" + next.value + " packs" : "−" + next.value + "% de temps"}</strong>
											</div>
											<Button disabled={balance < next.price || purchase.isPending} onClick={() => purchase.mutate({ sku: upgrade.sku, quantity: 1 })}>
												<Coins size={15} /> {next.price} C <ArrowRight size={15} />
											</Button>
										</>
									) : (
										<span className="shop-maxed">NIVEAU MAXIMUM</span>
									)}
								</div>
							</Panel>
						);
					})}
				</div>
			</section>

			{purchase.isError && <p className="form-error shop-error">{purchase.error.message}</p>}
			<p className="shop-footnote">Tous les achats utilisent uniquement les crédits gagnés dans WikiCard. Aucun achat en argent réel.</p>
		</div>
	);
}
