import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowRight, ShoppingBag } from "lucide-react";
import { LayoutGroup, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { api, idempotencyKey } from "../lib/api";
import { BACKGROUND_RESYNC_MS } from "../lib/realtime";
import type { PackOpening as PackOpeningData } from "../lib/types";
import { PackOpening } from "../components/PackOpening";
import { PackVisual } from "../components/PackVisual";
import { Button } from "../components/ui";

interface PackType {
	key: string;
	name: string;
	description: string;
	count: number;
	cardsPerPack: number;
	price: number | null;
	featured: boolean;
	dropRates: Record<string, number>;
}

interface PackBalance {
	count: number;
	regularCount?: number;
	bonus?: number;
	max: number;
	nextPackAt: string | null;
	serverNow?: string;
	syncedAt?: number;
	packsPerMinute?: number;
	cardsPerPack?: number;
	packTypes?: PackType[];
	upgrades?: { storageBonus: number; regenReductionPercent: number };
}

function displayBalance(balance: PackBalance, now: number) {
	const perMinute = balance.packsPerMinute ?? 2;
	const interval = 60_000 / perMinute;
	const bonus = balance.bonus ?? 0;
	const regularBase = balance.regularCount ?? Math.max(0, balance.count - bonus);
	const serverOffset = balance.serverNow && balance.syncedAt ? Date.parse(balance.serverNow) - balance.syncedAt : 0;
	const nextAt = balance.nextPackAt ? Date.parse(balance.nextPackAt) : NaN;
	if (regularBase >= balance.max || !Number.isFinite(nextAt)) return { count: regularBase + bonus, regularCount: regularBase, bonus, remaining: 0 };
	const serverTime = now + serverOffset;
	const elapsed = Math.max(0, serverTime - nextAt);
	const generated = serverTime >= nextAt ? 1 + Math.floor(elapsed / interval) : 0;
	const regularCount = Math.min(balance.max, regularBase + generated);
	if (regularCount >= balance.max) return { count: regularCount + bonus, regularCount, bonus, remaining: 0 };
	return { count: regularCount + bonus, regularCount, bonus, remaining: Math.max(0, nextAt + generated * interval - serverTime) };
}

export function HomePage() {
	const queryClient = useQueryClient();
	const [opening, setOpening] = useState<PackOpeningData | null>(null);
	const [selectedKey, setSelectedKey] = useState("STANDARD");
	const [now, setNow] = useState(() => Date.now());
	const packsQuery = useQuery({
		queryKey: ["packs"],
		queryFn: async () => ({ ...(await api<PackBalance>("/packs")), syncedAt: Date.now() }),
		refetchInterval: BACKGROUND_RESYNC_MS,
		refetchOnWindowFocus: true,
		staleTime: 30_000,
	});
	const open = useMutation({
		mutationFn: (packKey: string) =>
			api<PackOpeningData>("/packs/open", {
				method: "POST",
				headers: { "idempotency-key": idempotencyKey() },
				body: JSON.stringify({ packKey }),
			}),
		onSuccess: async (data) => {
			setOpening(data);
			await Promise.all([
				queryClient.invalidateQueries({ queryKey: ["packs"] }),
				queryClient.invalidateQueries({ queryKey: ["cards"] }),
				queryClient.invalidateQueries({ queryKey: ["shop"] }),
			]);
		},
	});

	useEffect(() => {
		const timer = window.setInterval(() => setNow(Date.now()), 250);
		return () => window.clearInterval(timer);
	}, []);

	const packs = packsQuery.data;
	const live = packs ? displayBalance(packs, now) : { count: 0, regularCount: 0, bonus: 0, remaining: 0 };
	const packTypes = packs?.packTypes ?? [
		{
			key: "STANDARD",
			name: "Pack standard",
			description: "Le pack qui se régénère automatiquement.",
			count: live.count,
			cardsPerPack: packs?.cardsPerPack ?? 5,
			price: null,
			featured: false,
			dropRates: {},
		},
	];
	const selected = packTypes.find((pack) => pack.key === selectedKey) ?? packTypes[0];
	const selectedCount = selected?.key === "STANDARD" ? live.count : (selected?.count ?? 0);
	const selectedCards = selected?.cardsPerPack ?? packs?.cardsPerPack ?? 5;
	const seconds = Math.ceil(live.remaining / 1000);
	const countdown = String(Math.floor(seconds / 60)).padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0");
	const canOpen = Boolean(selected && selectedCount > 0 && !open.isPending);
	const startOpening = () => {
		if (canOpen && selected) open.mutate(selected.key);
	};

	return (
		<LayoutGroup id="pack-opening-flow">
			<div className="page home-page home-minimal">
				<section className="home-pack-chamber" aria-label="Réserve de packs">
					<div className="home-pack-types" aria-label="Types de packs">
						{packTypes.map((pack) => {
							const count = pack.key === "STANDARD" ? live.count : pack.count;
							return (
								<button
									key={pack.key}
									type="button"
									className={"home-pack-type" + (selected?.key === pack.key ? " active" : "") + (pack.featured ? " featured" : "")}
									onClick={() => setSelectedKey(pack.key)}
									disabled={Boolean(opening)}>
									<span>{pack.name}</span>
									<strong>{count}</strong>
								</button>
							);
						})}
					</div>

					<div className="home-pack-hud" aria-live="polite">
						<div className="home-pack-count">
							<strong>{packs ? selectedCount : "-"}</strong>
							<span>
								{selected?.key === "STANDARD"
									? live.bonus > 0
										? "/ " + (packs?.max ?? 20) + " + " + live.bonus + " bonus"
										: "/ " + (packs?.max ?? 20)
									: " EN STOCK"}
							</span>
						</div>
						<div className="home-pack-countdown">
							{selected?.key !== "STANDARD" ? "SPÉCIAL" : packs && live.regularCount >= packs.max ? "MAX" : countdown}
						</div>
					</div>

					<div className="home-pack-focus">
						{!opening ? (
							<motion.button
								className={"pack-visual-button home-pack-button pack-kind-" + (selected?.key ?? "STANDARD").toLowerCase()}
								type="button"
								onClick={startOpening}
								disabled={!canOpen}
								aria-label={selectedCount ? "Ouvrir " + (selected?.name ?? "ce pack") : "Aucun pack disponible"}
								whileTap={{ scale: 0.985 }}>
								<PackVisual cards={selectedCards} action="OUVRIR" layoutId="active-pack" />
							</motion.button>
						) : (
							<div className="home-pack-placeholder" aria-hidden="true" />
						)}
					</div>

					<p className="home-pack-caption">{selected?.description}</p>

					{selectedCount > 0 ? (
						<Button className="home-open-button" onClick={startOpening} disabled={!canOpen}>
							{open.isPending ? "OUVERTURE…" : <>OUVRIR <ArrowRight size={18} /></>}
						</Button>
					) : selected?.key !== "STANDARD" ? (
						<Link to="/shop" className="wc-button home-open-button">
							ACHETER{selected?.price ? " · " + selected.price + " C" : ""} <ArrowRight size={18} />
						</Link>
					) : (
						<Button className="home-open-button" disabled>
							{countdown}
						</Button>
					)}

					<Link to="/shop" className="home-shop-link">
						<ShoppingBag size={13} /> Boutique · packs spéciaux et améliorations
					</Link>

					{open.error && (
						<span className="form-error home-pack-error" role="alert">
							{open.error.message}
						</span>
					)}
				</section>

				<PackOpening
					opening={opening}
					onClose={() => setOpening(null)}
					onContinue={startOpening}
					canContinue={canOpen}
					continuePending={open.isPending}
					continueError={open.error?.message}
				/>
			</div>
		</LayoutGroup>
	);
}
