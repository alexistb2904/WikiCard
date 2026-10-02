import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, Check, Coins, Gift, Package, Sparkles, Star, Trophy } from "lucide-react";
import { api } from "../lib/api";
import { Button, Panel, Progress } from "../components/ui";
import { playTone } from "../stores/audio";

type QuestStatus = "ACTIVE" | "COMPLETED" | "CLAIMED";
interface QuestProgress {
	id: string;
	progress: number;
	status: QuestStatus;
}
interface Quest {
	id: string;
	title: string;
	description: string;
	cadence: "DAILY" | "WEEKLY" | "ACHIEVEMENT";
	target: number;
	creditReward: string;
	xpReward: number;
	packReward: number;
	progress?: QuestProgress[];
}

const groups = [
	{ key: "DAILY" as const, title: "Aujourd’hui", caption: "Des objectifs rapides qui reviennent chaque jour.", icon: CalendarDays },
	{ key: "WEEKLY" as const, title: "Cette semaine", caption: "Des objectifs plus longs avec de meilleures récompenses.", icon: Trophy },
	{ key: "ACHIEVEMENT" as const, title: "Collections permanentes", caption: "Des objectifs ultimes, sans limite de temps, avec des récompenses exceptionnelles.", icon: Star },
];

const formatNumber = (value: string | number | bigint) => new Intl.NumberFormat("fr-FR").format(typeof value === "string" ? BigInt(value) : value);

export function QuestsPage() {
	const qc = useQueryClient();
	const query = useQuery({ queryKey: ["quests"], queryFn: () => api<Quest[]>("/quests") });
	const claim = useMutation({
		mutationFn: (id: string) => api(`/quests/${id}/claim`, { method: "POST" }),
		onSuccess: async () => {
			playTone("reward");
			await Promise.all([
				qc.invalidateQueries({ queryKey: ["quests"] }),
				qc.invalidateQueries({ queryKey: ["me"] }),
				qc.invalidateQueries({ queryKey: ["home"] }),
				qc.invalidateQueries({ queryKey: ["packs"] }),
			]);
		},
	});

	return (
		<div className="page quests-page quest-journal">
			<header className="page-header quest-journal-head">
				<div>
					<span className="eyebrow">JOURNAL DE PROGRESSION</span>
					<h1>Quêtes</h1>
					<p>Jouez, collectionnez et combattez. Les récompenses se récupèrent ici quand un objectif est terminé.</p>
				</div>
				<div className="quest-head-stamp" aria-hidden="true">
					<Sparkles />
					<span>MISSIONS</span>
				</div>
			</header>

			{query.isLoading && <Panel>Chargement des quêtes…</Panel>}
			{query.isError && (
				<Panel>
					<p className="form-error">Impossible de charger les quêtes.</p>
				</Panel>
			)}
			{claim.isError && (
				<Panel>
					<p className="form-error">Impossible de récupérer cette récompense.</p>
				</Panel>
			)}

			<div className="quest-sections">
				{groups.map(({ key, title, caption, icon: Icon }) => {
					const quests = query.data?.filter((quest) => quest.cadence === key) ?? [];
					if (!quests.length && query.data) return null;
					return (
						<section className="quest-section" key={key}>
							<div className="quest-section-title">
								<div className="quest-section-icon">
									<Icon size={18} />
								</div>
								<div>
									<h2>{title}</h2>
									<p>{caption}</p>
								</div>
								<span>
									{quests.filter((quest) => quest.progress?.[0]?.status === "CLAIMED").length}/{quests.length} récupérées
								</span>
							</div>
							<div className="quest-list">
								{quests.map((quest) => {
									const progress = quest.progress?.[0];
									const value = Math.min(quest.target, progress?.progress ?? 0);
									const status = progress?.status ?? "ACTIVE";
									const done = status === "COMPLETED" || status === "CLAIMED";
									return (
										<article className={`quest-ticket ${done ? "is-done" : ""} ${status === "CLAIMED" ? "is-claimed" : ""}`} key={quest.id}>
											<div className="quest-ticket-check">{done ? <Check size={18} /> : <Gift size={18} />}</div>
											<div className="quest-ticket-copy">
												<div className="quest-ticket-top">
													<div>
														<h3>{quest.title}</h3>
														<p>{quest.description}</p>
													</div>
													<strong>
														{formatNumber(value)}/{formatNumber(quest.target)}
													</strong>
												</div>
												<Progress value={value} max={quest.target} label={`${formatNumber(value)} sur ${formatNumber(quest.target)}`} />
												<div className="quest-ticket-bottom">
													<div className="quest-reward-chips" aria-label="Récompenses">
														{BigInt(quest.creditReward) > 0n && (
															<span>
																<Coins size={13} /> {formatNumber(quest.creditReward)} crédits
															</span>
														)}
														{quest.xpReward > 0 && (
															<span>
																<Star size={13} /> {formatNumber(quest.xpReward)} XP
															</span>
														)}
														{quest.packReward > 0 && (
															<span>
																<Package size={13} /> {formatNumber(quest.packReward)} pack{quest.packReward > 1 ? "s" : ""} bonus
															</span>
														)}
													</div>
													{status === "COMPLETED" && progress && (
														<Button disabled={claim.isPending} onClick={() => claim.mutate(progress.id)}>
															Récupérer
														</Button>
													)}
													{status === "CLAIMED" && (
														<span className="quest-claimed-label">
															<Check size={14} /> Récompense récupérée
														</span>
													)}
												</div>
											</div>
										</article>
									);
								})}
							</div>
						</section>
					);
				})}
			</div>
		</div>
	);
}
