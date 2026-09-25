import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { LayoutGroup, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { api, idempotencyKey } from "../lib/api";
import { BACKGROUND_RESYNC_MS } from "../lib/realtime";
import type { PackOpening as PackOpeningData } from "../lib/types";
import { PackOpening } from "../components/PackOpening";
import { PackVisual } from "../components/PackVisual";
import { Button } from "../components/ui";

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
	const [now, setNow] = useState(() => Date.now());
	const packsQuery = useQuery({ queryKey: ["packs"], queryFn: async () => ({ ...(await api<PackBalance>("/packs")), syncedAt: Date.now() }), refetchInterval: BACKGROUND_RESYNC_MS, refetchOnWindowFocus: true, staleTime: 30_000 });
	const open = useMutation({
		mutationFn: () => api<PackOpeningData>("/packs/open", { method: "POST", headers: { "idempotency-key": idempotencyKey() } }),
		onSuccess: async (data) => {
			setOpening(data);
			await Promise.all([queryClient.invalidateQueries({ queryKey: ["packs"] }), queryClient.invalidateQueries({ queryKey: ["cards"] })]);
		},
	});

	useEffect(() => {
		const timer = window.setInterval(() => setNow(Date.now()), 250);
		return () => window.clearInterval(timer);
	}, []);

	const packs = packsQuery.data;
	const live = packs ? displayBalance(packs, now) : { count: 0, regularCount: 0, bonus: 0, remaining: 0 };
	const seconds = Math.ceil(live.remaining / 1000);
	const countdown = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
	const canOpen = Boolean(packs && live.count > 0 && !open.isPending);
	const startOpening = () => {
		if (canOpen) open.mutate();
	};

	return (
		<LayoutGroup id="pack-opening-flow">
			<div className="page home-page home-minimal">
				<section className="home-pack-chamber" aria-label="Réserve de packs">
					<div className="home-pack-hud" aria-live="polite">
						<div className="home-pack-count">
							<strong>{packs ? live.count : "-"}</strong>
							<span>{live.bonus > 0 ? `/ ${packs?.max ?? 20} + ${live.bonus} bonus` : `/ ${packs?.max ?? 20}`}</span>
						</div>
						<div className="home-pack-countdown">{packs && live.regularCount >= packs.max ? "MAX" : countdown}</div>
					</div>

					<div className="home-pack-focus">
						{!opening ? (
							<motion.button
								className="pack-visual-button home-pack-button"
								type="button"
								onClick={startOpening}
								disabled={!canOpen}
								aria-label={live.count ? `Ouvrir un pack de ${packs?.cardsPerPack ?? 5} cartes` : "Aucun pack disponible"}
								whileTap={{ scale: 0.985 }}>
								<PackVisual cards={packs?.cardsPerPack ?? 5} action="OUVRIR" layoutId="active-pack" />
							</motion.button>
						) : (
							<div className="home-pack-placeholder" aria-hidden="true" />
						)}
					</div>

					<Button className="home-open-button" onClick={startOpening} disabled={!canOpen}>
						{open.isPending ? (
							"OUVERTURE…"
						) : live.count > 0 ? (
							<>
								OUVRIR <ArrowRight size={18} />
							</>
						) : (
							countdown
						)}
					</Button>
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
