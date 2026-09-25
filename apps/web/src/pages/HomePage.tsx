import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Menu, ShoppingBag, X } from "lucide-react";
import { LayoutGroup, motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import { api, idempotencyKey } from "../lib/api";
import { BACKGROUND_RESYNC_MS } from "../lib/realtime";
import type { PackOpening as PackOpeningData } from "../lib/types";
import { PackOpening } from "../components/PackOpening";
import { PackVisual } from "../components/PackVisual";
import { PackPreviewCard } from "../components/PackPreviewCard";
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
	const [choicesOpen, setChoicesOpen] = useState(false);
	const choicesTriggerRef = useRef<HTMLButtonElement>(null);
	const choicesCloseRef = useRef<HTMLButtonElement>(null);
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

	useEffect(() => {
		if (!choicesOpen) return;
		choicesCloseRef.current?.focus();
		const onEscape = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				setChoicesOpen(false);
				choicesTriggerRef.current?.focus();
			}
		};
		window.addEventListener("keydown", onEscape);
		return () => window.removeEventListener("keydown", onEscape);
	}, [choicesOpen]);

	const packs = packsQuery.data;
	const live = packs ? displayBalance(packs, now) : { count: 0, regularCount: 0, bonus: 0, remaining: 0 };
	const packTypes = packs?.packTypes ?? [
		{
			key: "STANDARD",
			name: "Pack standard",
			description: "Le pack de base, avec des cartes de toutes les raretés.",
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
	const choosePack = (key: string) => {
		setSelectedKey(key);
		setChoicesOpen(false);
		choicesTriggerRef.current?.focus();
	};
	const closeChoices = () => {
		setChoicesOpen(false);
		choicesTriggerRef.current?.focus();
	};
	const keepFocusInChoices = (event: ReactKeyboardEvent<HTMLElement>) => {
		if (event.key !== "Tab") return;
		const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
		if (!buttons.length) return;
		const first = buttons[0];
		const last = buttons[buttons.length - 1];
		if (event.shiftKey && document.activeElement === first) {
			event.preventDefault();
			last?.focus();
		} else if (!event.shiftKey && document.activeElement === last) {
			event.preventDefault();
			first?.focus();
		}
	};
	const renderPackChoice = (pack: PackType) => {
		const count = pack.key === "STANDARD" ? live.count : pack.count;
		return (
			<button
				key={pack.key}
				type="button"
				className={"home-pack-type" + (selected?.key === pack.key ? " active" : "") + (pack.featured ? " featured" : "")}
				onClick={() => choosePack(pack.key)}
				disabled={Boolean(opening)}
				aria-pressed={selected?.key === pack.key}>
				<PackPreviewCard packKey={pack.key} cards={pack.cardsPerPack} />
				<span className="home-pack-type-copy">
					<span className="home-pack-type-name">{pack.name}</span>
					<span className="home-pack-type-detail">{pack.cardsPerPack} cartes</span>
				</span>
				<strong className="home-pack-type-stock" aria-label={`${count} en stock`}>
					{count}
				</strong>
			</button>
		);
	};

	return (
		<LayoutGroup id="pack-opening-flow">
			<div className="page home-page home-minimal">
				<section className={"home-pack-chamber" + (choicesOpen ? " choices-open" : "")} aria-label="Réserve de packs">
					<aside className="home-pack-rail home-pack-rail-left" aria-label="Choix des packs">
						<p className="home-pack-rail-label">PACKS DISPONIBLES</p>
						{packTypes.map(renderPackChoice)}
					</aside>
					<button
						ref={choicesTriggerRef}
						className="home-pack-mobile-trigger"
						type="button"
						onClick={() => setChoicesOpen(true)}
						aria-expanded={choicesOpen}
						aria-controls="home-pack-mobile-sidebar"
						disabled={Boolean(opening)}>
						<Menu size={18} /> Choisir un pack <span>{selected?.name}</span>
					</button>
					{choicesOpen && <button type="button" className="home-pack-mobile-backdrop" onClick={closeChoices} aria-label="Fermer le choix des packs" />}
					<aside
						id="home-pack-mobile-sidebar"
						className={"home-pack-mobile-sidebar" + (choicesOpen ? " is-open" : "")}
						role="dialog"
						aria-modal={choicesOpen}
						aria-label="Choisir un pack"
						aria-hidden={!choicesOpen}
						onKeyDown={keepFocusInChoices}>
						<div className="home-pack-mobile-sidebar-head">
							<span>CHOISIR UN PACK</span>
							<button ref={choicesCloseRef} type="button" onClick={closeChoices} aria-label="Fermer">
								<X size={20} />
							</button>
						</div>
						<div className="home-pack-mobile-list">{packTypes.map(renderPackChoice)}</div>
					</aside>

					<div className="home-pack-center">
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
							<div className="home-pack-countdown">{selected?.key !== "STANDARD" ? "SPÉCIAL" : packs && live.regularCount >= packs.max ? "MAX" : countdown}</div>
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
									<PackVisual cards={selectedCards} action="OUVRIR" packKey={selected?.key ?? "STANDARD"} layoutId="active-pack" />
								</motion.button>
							) : (
								<div className="home-pack-placeholder" aria-hidden="true" />
							)}
						</div>

						<p className="home-pack-caption">{selected?.description}</p>

						{selectedCount > 0 ? (
							<Button className="home-open-button" onClick={startOpening} disabled={!canOpen}>
								{open.isPending ? (
									"OUVERTURE…"
								) : (
									<>
										OUVRIR <ArrowRight size={18} />
									</>
								)}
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

						{open.error && (
							<span className="form-error home-pack-error" role="alert">
								{open.error.message}
							</span>
						)}
					</div>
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
