import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { LayoutGroup, motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Check, Gavel, PackageOpen, Trash2, Zap, X } from "lucide-react";
import { advanceOpening, beginOpening, completeGathering, initialOpeningState, revealClass, type OpeningState } from "../lib/opening-flow";
import { api, idempotencyKey } from "../lib/api";
import { requestPushNotificationsFromGameplayAction } from "../lib/pwa";
import type { PackOpening as PackOpeningData, Rarity } from "../lib/types";
import { playCardReveal, playTone } from "../stores/audio";
import { PackVisual } from "./PackVisual";
import { WikiCard } from "./WikiCard";
import { Button } from "./ui";

const labels: Record<Rarity, string> = {
	BASIC: "Basique",
	COMMON: "Commune",
	ULTRA_COMMON: "Ultra commune",
	RARE: "Rare",
	ULTRA_RARE: "Ultra rare",
	LEGENDARY: "Légendaire",
	MYTHIC: "Mythique",
};

function effectiveImage(opening: PackOpeningData | null, index: number) {
	const definition = opening?.cards[index]?.definition;
	return definition ? (definition.imageOverrideUrl ?? definition.article.imageUrl) : null;
}

export function PackOpening({
	opening,
	onClose,
	onContinue,
	canContinue,
	continuePending,
	continueError,
	demoMode = false,
	onCreateAccount,
}: {
	opening: PackOpeningData | null;
	onClose(): void;
	onContinue(): void;
	canContinue: boolean;
	continuePending: boolean;
	continueError?: string | undefined;
	demoMode?: boolean;
	onCreateAccount?: () => void;
}) {
	const [flow, setFlow] = useState<OpeningState>(() => initialOpeningState());
	const [transitioning, setTransitioning] = useState(false);
	const [tearFlash, setTearFlash] = useState(false);
	const [quickMode, setQuickMode] = useState(false);
	const [mobileActionCardId, setMobileActionCardId] = useState<string | null>(null);
	const [auctionCardId, setAuctionCardId] = useState<string | null>(null);
	const [trashCardId, setTrashCardId] = useState<string | null>(null);
	const [startingPrice, setStartingPrice] = useState("");
	const [durationMinutes, setDurationMinutes] = useState(1440);
	const [cardActionState, setCardActionState] = useState<Record<string, "auctioned" | "recycled">>({});
	const recycleKeys = useRef(new Map<string, string>());
	const qc = useQueryClient();
	const stageRef = useRef<HTMLDivElement>(null);
	const gatherTimer = useRef<number | null>(null);
	const quickTimer = useRef<number | null>(null);
	const reduceMotion = useReducedMotion();
	const cards = opening?.cards ?? [];
	const current = flow.index >= 0 ? cards[flow.index] : undefined;
	const rarity = current?.definition.rarity ?? opening?.bestRarity ?? "BASIC";
	const reveal = revealClass(rarity);
	const revealedCount = flow.index >= 0 ? flow.index + 1 : 0;
	const remaining = Math.max(0, cards.length - revealedCount);

	const auctionCard = cards.find((entry) => entry.cardInstanceId === auctionCardId) ?? null;
	const trashCard = cards.find((entry) => entry.cardInstanceId === trashCardId) ?? null;

	const createAuction = useMutation({
		mutationFn: ({ cardInstanceId, price, duration }: { cardInstanceId: string; price: string; duration: number }) =>
			api("/market/auctions", {
				method: "POST",
				body: JSON.stringify({ cardInstanceId, startingPrice: price, durationMinutes: duration }),
			}),
		onSuccess: async (_result, variables) => {
			playTone("success");
			setCardActionState((current) => ({ ...current, [variables.cardInstanceId]: "auctioned" }));
			setMobileActionCardId(null);
			setAuctionCardId(null);
			setStartingPrice("");
			setDurationMinutes(1440);
			await Promise.all([
				qc.invalidateQueries({ queryKey: ["market"] }),
				qc.invalidateQueries({ queryKey: ["market-sellable"] }),
				qc.invalidateQueries({ queryKey: ["collection"] }),
				qc.invalidateQueries({ queryKey: ["quests"] }),
			]);
		},
	});

	const recycleCard = useMutation({
		mutationFn: ({ cardInstanceId, key }: { cardInstanceId: string; key: string }) =>
			api<{ ok: boolean; reward: string; balance: string; replayed: boolean }>(`/collection/${cardInstanceId}/recycle`, {
				method: "POST",
				headers: { "idempotency-key": key },
			}),
		onSuccess: async (_result, variables) => {
			playTone("coin");
			setCardActionState((current) => ({ ...current, [variables.cardInstanceId]: "recycled" }));
			setMobileActionCardId(null);
			setTrashCardId(null);
			await Promise.all([
				qc.invalidateQueries({ queryKey: ["me"] }),
				qc.invalidateQueries({ queryKey: ["collection"] }),
				qc.invalidateQueries({ queryKey: ["market-sellable"] }),
			]);
		},
	});

	function recycleKey(cardInstanceId: string) {
		const existing = recycleKeys.current.get(cardInstanceId);
		if (existing) return existing;
		const key = idempotencyKey();
		recycleKeys.current.set(cardInstanceId, key);
		return key;
	}

	function clearGatherTimer() {
		if (gatherTimer.current === null) return;
		window.clearTimeout(gatherTimer.current);
		gatherTimer.current = null;
	}

	function clearQuickTimer() {
		if (quickTimer.current === null) return;
		window.clearTimeout(quickTimer.current);
		quickTimer.current = null;
	}

	useEffect(() => {
		if (!opening) return;
		clearGatherTimer();
		clearQuickTimer();
		setFlow(initialOpeningState());
		setTransitioning(false);
		setTearFlash(false);
		setMobileActionCardId(null);
		setAuctionCardId(null);
		setTrashCardId(null);
		setStartingPrice("");
		setDurationMinutes(1440);
		setCardActionState({});
		recycleKeys.current.clear();
		return () => {
			clearGatherTimer();
			clearQuickTimer();
		};
	}, [opening?.id]);

	useEffect(() => {
		if (!opening) return;
		const prior = document.body.style.overflow;
		document.body.style.overflow = "hidden";
		const frame = window.requestAnimationFrame(() => {
			const primary = stageRef.current?.querySelector<HTMLElement>('[data-opening-primary="true"]:not([disabled])');
			const fallback = stageRef.current?.querySelector<HTMLElement>("button:not([disabled])");
			(primary ?? fallback)?.focus();
		});
		return () => {
			window.cancelAnimationFrame(frame);
			document.body.style.overflow = prior;
		};
	}, [opening]);

	useEffect(() => {
		if (!opening) return;
		opening.cards.forEach((_card, index) => {
			const source = effectiveImage(opening, index);
			if (!source) return;
			const image = new Image();
			image.decoding = "async";
			image.src = source;
		});
	}, [opening?.id]);

	function finish(playSound = true) {
		clearGatherTimer();
		setTransitioning(false);
		setFlow({ phase: "summary", index: Math.max(flow.index, cards.length - 1), gathering: false });
		if (playSound) playTone("complete");
	}

	function closeOpening() {
		clearGatherTimer();
		clearQuickTimer();
		setQuickMode(false);
		setAuctionCardId(null);
		setTrashCardId(null);
		onClose();
	}

	function stopQuickAndFinish() {
		clearQuickTimer();
		setQuickMode(false);
		finish();
	}

	function tear() {
		if (transitioning || flow.phase !== "sealed") return;
		const first = cards[0];
		if (!first) {
			setFlow(beginOpening(0));
			return;
		}
		playTone("packTear");
		playCardReveal(first.definition.rarity, true);
		setTearFlash(true);
		setTransitioning(!reduceMotion);
		setFlow(beginOpening(cards.length));
		if (reduceMotion && cards.length === 1) {
			gatherTimer.current = window.setTimeout(
				() => {
					gatherTimer.current = null;
					setFlow((state) => completeGathering(state));
					playTone("complete");
				},
				quickMode ? 40 : 100
			);
		}
	}

	function draw() {
		if (transitioning || flow.phase !== "revealing" || flow.gathering) return;
		const next = advanceOpening(flow, cards.length);
		if (next === flow || next.index === flow.index) return;
		const nextCard = cards[next.index];
		if (!nextCard) return;
		clearGatherTimer();
		playCardReveal(nextCard.definition.rarity);
		setTransitioning(!reduceMotion);
		setFlow(next);
		if (reduceMotion && next.gathering) {
			gatherTimer.current = window.setTimeout(
				() => {
					gatherTimer.current = null;
					setFlow((state) => completeGathering(state));
					playTone("complete");
				},
				quickMode ? 40 : 100
			);
		}
	}

	function revealFinished() {
		setTransitioning(false);
		if (tearFlash) setTearFlash(false);
		if (!flow.gathering || gatherTimer.current !== null) return;
		gatherTimer.current = window.setTimeout(
			() => {
				gatherTimer.current = null;
				setFlow((state) => completeGathering(state));
				playTone("complete");
			},
			reduceMotion ? (quickMode ? 40 : 100) : quickMode ? 110 : 720
		);
	}

	useEffect(() => {
		clearQuickTimer();
		if (!quickMode || !opening) return clearQuickTimer;

		if (continueError) {
			setQuickMode(false);
			return clearQuickTimer;
		}

		if (flow.phase === "summary") {
			if (continuePending) return clearQuickTimer;
			if (!canContinue) {
				setQuickMode(false);
				return clearQuickTimer;
			}
			quickTimer.current = window.setTimeout(
				() => {
					quickTimer.current = null;
					onContinue();
				},
				reduceMotion ? 40 : 180
			);
			return clearQuickTimer;
		}

		if (transitioning || flow.gathering) return clearQuickTimer;

		quickTimer.current = window.setTimeout(
			() => {
				quickTimer.current = null;
				if (flow.phase === "sealed") tear();
				else if (flow.phase === "revealing") draw();
			},
			reduceMotion ? 20 : flow.phase === "sealed" ? 110 : 70
		);

		return clearQuickTimer;
	}, [quickMode, opening?.id, flow.phase, flow.index, flow.gathering, transitioning, canContinue, continuePending, continueError]);

	useEffect(() => {
		if (!opening) return;
		const onKey = (event: KeyboardEvent) => {
			if (event.key === "Tab") {
				const focusable = Array.from(
					stageRef.current?.querySelectorAll<HTMLElement>(
						'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
					) ?? []
				);
				if (focusable.length) {
					const first = focusable[0]!;
					const last = focusable[focusable.length - 1]!;
					if (event.shiftKey && document.activeElement === first) {
						event.preventDefault();
						last.focus();
					} else if (!event.shiftKey && document.activeElement === last) {
						event.preventDefault();
						first.focus();
					}
				}
				return;
			}
			if (event.key === "Escape") {
				event.preventDefault();
				if (auctionCardId) {
					setAuctionCardId(null);
					return;
				}
				if (trashCardId) {
					setTrashCardId(null);
					return;
				}
				flow.phase === "summary" ? closeOpening() : quickMode ? stopQuickAndFinish() : finish();
			}
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [opening, flow, onClose, quickMode, auctionCardId, trashCardId]);

	if (!opening) return null;

	const packAction = flow.phase === "sealed" ? "DÉCHIRER" : flow.gathering ? "ASSEMBLAGE" : remaining > 0 ? "SUIVANTE" : "VIDE";
	const sharedLastId = cards.length ? `pack-final-${opening.id}-${cards[cards.length - 1]!.id}` : undefined;

	const stage = (
		<LayoutGroup id={`opening-${opening.id}`}>
			<motion.div
				ref={stageRef}
				tabIndex={-1}
				className={`pack-stage phase-${flow.phase} rarity-${rarity.toLowerCase().replaceAll("_", "-")} reveal-${reveal} ${quickMode ? "quick-opening" : ""}`}
				role="dialog"
				aria-modal="true"
				aria-label="Ouverture du pack"
				initial={{ opacity: 0 }}
				animate={{ opacity: 1 }}
				exit={{ opacity: 0 }}
				transition={{ duration: reduceMotion ? 0 : quickMode ? 0.08 : 0.16 }}>
				<div className="opening-stage-lines" aria-hidden="true">
					<span />
					<span />
					<span />
				</div>
				<div className="opening-topline">
					<span>
						{demoMode ? (
							<>
								WIKICARD <i /> PACK DÉMO
							</>
						) : (
							<>
								WIKICARD <i /> DROP {opening.id.slice(0, 6).toUpperCase()}
							</>
						)}
					</span>
					<span>{quickMode ? "OUVERTURE RAPIDE" : flow.phase === "summary" ? "PACK COMPLET" : `${revealedCount} / ${cards.length}`}</span>
				</div>
				<button
					className="pack-close"
					type="button"
					onClick={flow.phase === "summary" ? closeOpening : quickMode ? stopQuickAndFinish : () => finish()}
					aria-label={flow.phase === "summary" ? "Fermer" : quickMode ? "Arrêter l’ouverture rapide et voir le tirage" : "Voir toutes les cartes"}>
					<X size={20} />
				</button>

				{flow.phase !== "summary" && (
					<motion.button
						className={`pack-visual-button opening-physical-pack ${flow.phase === "sealed" ? "is-sealed" : "is-open"}`}
						type="button"
						data-opening-primary="true"
						onClick={flow.phase === "sealed" ? tear : draw}
						disabled={transitioning || flow.gathering || (flow.phase === "revealing" && remaining === 0)}
						aria-label={
							flow.phase === "sealed"
								? "Déchirer le paquet"
								: flow.gathering
									? "Assemblage du tirage"
									: remaining
										? `Révéler la carte ${revealedCount + 1}`
										: "Paquet vide"
						}
						animate={
							flow.phase === "sealed"
								? { x: 0, y: 0, rotate: -2, scale: 1, opacity: 1 }
								: { x: reduceMotion ? 0 : "var(--open-pack-x)", y: reduceMotion ? 0 : 38, rotate: -7, scale: 0.61, opacity: flow.gathering ? 0.2 : 1 }
						}
						transition={
							reduceMotion
								? { duration: 0 }
								: quickMode
									? { type: "spring", stiffness: 650, damping: 39, mass: 0.42 }
									: { type: "spring", stiffness: 330, damping: 31, mass: 0.72 }
						}>
						<PackVisual
							cards={flow.phase === "sealed" ? cards.length : remaining}
							action={packAction}
							packKey={opening?.packKey ?? "STANDARD"}
							compact={flow.phase === "revealing"}
							torn={flow.phase === "revealing"}
							{...(flow.phase === "sealed" ? { layoutId: "active-pack" } : {})}
						/>
					</motion.button>
				)}

				{tearFlash && !reduceMotion && (
					<motion.div
						className="tear-flare"
						aria-hidden="true"
						initial={{ opacity: 0, scaleX: 0.4 }}
						animate={{ opacity: [0, 1, 0], scaleX: [0.4, 1, 1.25] }}
						transition={{ duration: quickMode ? 0.12 : 0.25 }}
						onAnimationComplete={() => setTearFlash(false)}>
						<span />
					</motion.div>
				)}

				{flow.phase === "sealed" && (
					<motion.div className="opening-sealed-copy" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
						<span className="opening-kicker">WIKI DROP / {cards.length} CARTES</span>
						<h2>
							Déchirez.
							<br />
							Découvrez.
						</h2>
						<p>Le contenu du pack est déjà scellé. Touchez le paquet pour révéler la première carte.</p>
					</motion.div>
				)}

				{flow.phase === "revealing" && current && (
					<div className={`opening-reveal-shell ${flow.gathering ? "is-gathering" : ""}`}>
						<motion.div
							className={`reveal-card-stage ${flow.gathering ? "is-final-card" : ""}`}
							key={current.id}
							{...(flow.gathering && sharedLastId ? { layoutId: sharedLastId } : {})}
							data-rarity={rarity}
							initial={reduceMotion ? false : { opacity: 0.98, x: -34, y: 10, rotateZ: -1.1, scale: 0.965, filter: "brightness(1.08)" }}
							animate={reduceMotion ? { opacity: 1 } : { opacity: 1, x: 0, y: 0, rotateZ: 0, scale: 1, filter: "brightness(1)" }}
							transition={
								reduceMotion
									? { duration: 0 }
									: { duration: quickMode ? 0.1 : reveal === "jackpot" ? 0.34 : reveal === "epic" ? 0.29 : 0.22, ease: [0.16, 1, 0.3, 1] }
							}
							onAnimationComplete={revealFinished}>
							<div className="reveal-card-meta">
								<span>
									{String(revealedCount).padStart(2, "0")} / {String(cards.length).padStart(2, "0")}
								</span>
								<strong>{labels[rarity]}</strong>
							</div>
							<div className="reveal-card-visual">
								{reveal !== "standard" && !reduceMotion && (
									<>
										<div className={`reveal-card-aura aura-${reveal}`} aria-hidden="true" />
										<div className={`rarity-field field-${reveal}`} aria-hidden="true">
											{Array.from(
												{
													length: quickMode
														? reveal === "jackpot"
															? 12
															: reveal === "epic"
																? 8
																: 5
														: reveal === "jackpot"
															? 30
															: reveal === "epic"
																? 18
																: 10,
												},
												(_, index) => (
													<i key={index} style={{ "--i": index } as CSSProperties} />
												)
											)}
										</div>
									</>
								)}
								<WikiCard card={current.definition} effect="opening" />
							</div>
						</motion.div>

						<motion.div
							className="reveal-copy"
							key={`copy-${current.id}`}
							initial={reduceMotion ? false : { opacity: 0.72, x: 8 }}
							animate={{ opacity: flow.gathering ? 0.64 : 1, x: 0 }}
							transition={{ duration: reduceMotion ? 0 : quickMode ? 0.07 : 0.18 }}>
							<span className="opening-kicker">
								{reveal === "jackpot" ? "MYTHIC DROP" : reveal === "epic" ? "PREMIUM DROP" : reveal === "rare" ? "RARE DROP" : "ARTICLE ACQUIS"}
							</span>
							<h2>{current.definition.article.title}</h2>
							<div className="reveal-statline">
								<span>
									<small>ATK</small>
									<b>{current.definition.attack}</b>
								</span>
								<span>
									<small>DEF</small>
									<b>{current.definition.defense}</b>
								</span>
								<span>
									<small>PWR</small>
									<b>{current.definition.power}</b>
								</span>
							</div>
							<div className="draw-pips" aria-label={`${revealedCount} cartes révélées sur ${cards.length}`}>
								{cards.map((entry, index) => (
									<span key={entry.id} className={index < revealedCount ? "done" : ""} />
								))}
							</div>
							<Button onClick={draw} disabled={transitioning || flow.gathering || remaining === 0}>
								{flow.gathering ? (
									"TIRAGE COMPLET…"
								) : remaining > 0 ? (
									<>
										SUIVANTE <ArrowRight size={18} />
									</>
								) : (
									"PACK COMPLET"
								)}
							</Button>
						</motion.div>
					</div>
				)}

				{flow.phase === "summary" && (
					<motion.div
						className="pack-summary pack-summary-cinematic"
						initial={{ opacity: 0 }}
						animate={{ opacity: 1 }}
						transition={{ duration: reduceMotion ? 0 : quickMode ? 0.08 : 0.2 }}>
						<motion.div
							className="pack-summary-heading"
							initial={reduceMotion ? false : { opacity: 0, y: 10 }}
							animate={{ opacity: 1, y: 0 }}
							transition={{ delay: reduceMotion ? 0 : quickMode ? 0.02 : 0.12 }}>
							<span className="opening-kicker">DROP COMPLET</span>
							<h2>Votre tirage</h2>
							<p>
								Meilleure rareté <strong>{labels[opening.bestRarity]}</strong>
							</p>
						</motion.div>
						<div className="summary-grid pack-gather-grid">
							{cards.map((entry, index) => {
								const last = index === cards.length - 1;
								const actionState = cardActionState[entry.cardInstanceId];
								const actionsOpen = mobileActionCardId === entry.cardInstanceId;
								return (
									<motion.div
										className={`gather-card pack-summary-card ${last ? "is-last-shared" : ""} ${actionsOpen ? "is-actions-open" : ""} ${actionState ? `is-${actionState}` : ""}`}
										key={entry.id}
										{...(last && sharedLastId ? { layoutId: sharedLastId } : {})}
										initial={reduceMotion || last ? false : { opacity: 0, x: -24, y: 20, rotate: (index - 1.5) * -1.5, scale: 0.93 }}
										animate={{ opacity: 1, x: 0, y: 0, rotate: 0, scale: 1 }}
										transition={
											last
												? { layout: { type: "spring", stiffness: quickMode ? 520 : 260, damping: quickMode ? 36 : 27, mass: quickMode ? 0.46 : 0.72 } }
												: {
														type: "spring",
														stiffness: quickMode ? 520 : 300,
														damping: quickMode ? 34 : 26,
														delay: reduceMotion ? 0 : quickMode ? 0.01 + index * 0.012 : 0.04 + index * 0.055,
													}
										}>
										<WikiCard
											card={entry.definition}
											compact
											effect="summary"
											onClick={() => {
												if (demoMode || quickMode || actionState) return;
												setMobileActionCardId((current) => (current === entry.cardInstanceId ? null : entry.cardInstanceId));
											}}
										/>
										{!demoMode &&
											(actionState ? (
												<div className="pack-card-action-done" role="status">
													<Check size={14} />
													{actionState === "auctioned" ? "Mise aux enchères" : "Recyclée · +1 C"}
												</div>
											) : (
												<>
													<div className="pack-card-mobile-hint">Touchez la carte pour les actions</div>
													<div className="pack-card-actions">
														<button
															type="button"
															className="pack-card-action auction"
															disabled={quickMode}
															onClick={() => {
																createAuction.reset();
																setAuctionCardId(entry.cardInstanceId);
																setStartingPrice("");
																setDurationMinutes(1440);
															}}>
															<Gavel size={14} /> Mettre aux enchères
														</button>
														<button
															type="button"
															className="pack-card-action trash"
															disabled={quickMode}
															onClick={() => {
																recycleCard.reset();
																setTrashCardId(entry.cardInstanceId);
															}}>
															<Trash2 size={14} /> Poubelle <span>+1 C</span>
														</button>
													</div>
												</>
											))}
									</motion.div>
								);
							})}
						</div>
						<motion.div
							className={`summary-actions ${demoMode ? "summary-actions-demo" : ""}`}
							initial={reduceMotion ? false : { opacity: 0, y: 8 }}
							animate={{ opacity: 1, y: 0 }}
							transition={{ delay: reduceMotion ? 0 : quickMode ? 0.04 : 0.28 }}>
							{demoMode ? (
								<Button onClick={onCreateAccount ?? closeOpening}>
									CRÉER UN COMPTE <ArrowRight size={18} />
								</Button>
							) : (
								<>
									<Button onClick={onContinue} disabled={!canContinue || quickMode}>
										{continuePending ? (
											"PRÉPARATION…"
										) : canContinue ? (
											<>
												AUTRE PACK <PackageOpen size={18} />
											</>
										) : (
											"PLUS DE PACK"
										)}
									</Button>
									<Button
										onClick={() => setQuickMode((active) => !active)}
										disabled={!quickMode && (!canContinue || continuePending)}
										aria-pressed={quickMode}
										title={quickMode ? "Arrêter après ce pack" : "Ouvrir automatiquement tous les packs restants"}>
										{quickMode ? (
											<>
												ARRÊTER RAPIDE <X size={18} />
											</>
										) : canContinue ? (
											<>
												OUVERTURE RAPIDE <Zap size={18} />
											</>
										) : (
											"RAPIDE INDISPONIBLE"
										)}
									</Button>
									<button className="summary-exit" onClick={closeOpening} type="button">
										Retour à l’accueil
									</button>
								</>
							)}
						</motion.div>
						{!demoMode && continueError && (
							<span className="form-error" role="alert">
								{continueError}
							</span>
						)}
					</motion.div>
				)}

				{!demoMode && auctionCard && (
					<div className="pack-action-backdrop" onMouseDown={(event) => event.currentTarget === event.target && !createAuction.isPending && setAuctionCardId(null)}>
						<motion.div
							className="pack-action-modal"
							role="dialog"
							aria-modal="true"
							aria-label={`Mettre ${auctionCard.definition.article.title} aux enchères`}
							initial={{ opacity: 0, y: 14, scale: 0.98 }}
							animate={{ opacity: 1, y: 0, scale: 1 }}>
							<button className="pack-action-modal-close" type="button" onClick={() => setAuctionCardId(null)} disabled={createAuction.isPending} aria-label="Fermer">
								<X size={18} />
							</button>
							<span className="opening-kicker">MISE AUX ENCHÈRES</span>
							<h3>{auctionCard.definition.article.title}</h3>
							<p>Cette carte sera immédiatement verrouillée dans le marché, comme depuis le menu Enchères.</p>
							<form
								onSubmit={(event) => {
									event.preventDefault();
									if (!startingPrice || !/^\d+$/.test(startingPrice) || BigInt(startingPrice) <= 0n) return;
									requestPushNotificationsFromGameplayAction();
									createAuction.mutate({ cardInstanceId: auctionCard.cardInstanceId, price: startingPrice, duration: durationMinutes });
								}}>
								<label>
									Prix de départ
									<div className="pack-action-price">
										<input
											type="number"
											min="1"
											step="1"
											value={startingPrice}
											onChange={(event) => setStartingPrice(event.target.value)}
											placeholder="Ex. 250"
											required
										/>
										<span>C</span>
									</div>
								</label>
								<fieldset>
									<legend>Durée</legend>
									<div className="pack-action-durations">
										{[
											[60, "1 h"],
											[360, "6 h"],
											[1440, "24 h"],
											[10080, "7 j"],
										].map(([value, label]) => (
											<button
												key={value}
												type="button"
												className={durationMinutes === value ? "active" : ""}
												onClick={() => setDurationMinutes(Number(value))}>
												{label}
											</button>
										))}
									</div>
								</fieldset>
								{createAuction.isError && (
									<p className="form-error" role="alert">
										{createAuction.error.message}
									</p>
								)}
								<Button disabled={createAuction.isPending || !startingPrice}>
									<Gavel size={16} />
									{createAuction.isPending ? "Mise en vente…" : "Confirmer la mise aux enchères"}
								</Button>
							</form>
						</motion.div>
					</div>
				)}

				{!demoMode && trashCard && (
					<div className="pack-action-backdrop" onMouseDown={(event) => event.currentTarget === event.target && !recycleCard.isPending && setTrashCardId(null)}>
						<motion.div
							className="pack-action-modal pack-trash-modal"
							role="dialog"
							aria-modal="true"
							aria-label={`Recycler ${trashCard.definition.article.title}`}
							initial={{ opacity: 0, y: 14, scale: 0.98 }}
							animate={{ opacity: 1, y: 0, scale: 1 }}>
							<button className="pack-action-modal-close" type="button" onClick={() => setTrashCardId(null)} disabled={recycleCard.isPending} aria-label="Fermer">
								<X size={18} />
							</button>
							<span className="opening-kicker">POUBELLE</span>
							<h3>Recycler cette carte ?</h3>
							<p>
								<strong>{trashCard.definition.article.title}</strong> sera supprimée définitivement de votre collection et vous recevrez <b>+1 crédit</b>.
							</p>
							<p className="pack-trash-warning">Cette action est irréversible.</p>
							{recycleCard.isError && (
								<p className="form-error" role="alert">
									{recycleCard.error.message}
								</p>
							)}
							<div className="pack-trash-actions">
								<button type="button" className="summary-exit" onClick={() => setTrashCardId(null)} disabled={recycleCard.isPending}>
									Annuler
								</button>
								<Button
									className="pack-trash-confirm"
									disabled={recycleCard.isPending}
									onClick={() => recycleCard.mutate({ cardInstanceId: trashCard.cardInstanceId, key: recycleKey(trashCard.cardInstanceId) })}>
									<Trash2 size={16} />
									{recycleCard.isPending ? "Recyclage…" : "Supprimer · +1 C"}
								</Button>
							</div>
						</motion.div>
					</div>
				)}
			</motion.div>
		</LayoutGroup>
	);

	return createPortal(stage, document.body);
}
