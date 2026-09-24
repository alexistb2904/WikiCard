import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Gift, Sparkles } from "lucide-react";
import { api } from "../lib/api";
import { Button, Panel, Progress } from "../components/ui";
import { playTone } from "../stores/audio";

export function QuestsPage() {
	const qc = useQueryClient();
	const query = useQuery({ queryKey: ["quests"], queryFn: () => api<any[]>("/quests") });
	const claim = useMutation({
		mutationFn: (id: string) => api(`/quests/${id}/claim`, { method: "POST" }),
		onSuccess: async () => {
			playTone("reward");
			await Promise.all([qc.invalidateQueries({ queryKey: ["quests"] }), qc.invalidateQueries({ queryKey: ["me"] })]);
		},
	});
	return (
		<div className="page quests-page">
			<header className="page-header">
				<div>
					<span className="eyebrow">PROGRESSION</span>
					<h1>Quêtes</h1>
					<p>De nouveaux objectifs chaque jour et chaque semaine. Jouez normalement pour gagner quelques crédits.</p>
				</div>
				<Sparkles />
			</header>
			{query.isLoading && <p role="status">Chargement des quêtes…</p>}
			{query.isError && <p role="alert">Impossible de charger les quêtes.</p>}
			{claim.isError && <p role="alert">Impossible de récupérer cette récompense.</p>}
			<div className="quest-board">
				{query.data?.map((quest) => {
					const progress = quest.progress?.[0];
					const value = progress?.progress ?? 0;
					return (
						<Panel key={quest.id} className={`quest-card ${progress?.status === "COMPLETED" ? "complete" : ""}`}>
							<div className="quest-icon">{progress?.status === "COMPLETED" ? <CheckCircle2 /> : <Gift />}</div>
							<div className="quest-content">
								<span className="eyebrow">{quest.cadence === "DAILY" ? "Aujourd’hui" : "Cette semaine"}</span>
								<h3>{quest.title}</h3>
								<p>{quest.description}</p>
								<Progress value={value} max={quest.target} label={`${value} sur ${quest.target}`} />
								<div className="quest-rewards">
									<span>{quest.creditReward} crédits</span>
								</div>
							</div>
							{progress?.status === "COMPLETED" && (
								<Button disabled={claim.isPending} onClick={() => claim.mutate(progress.id)}>
									Récupérer
								</Button>
							)}
							{progress?.status === "CLAIMED" && <span>Récupérée</span>}
						</Panel>
					);
				})}
			</div>
		</div>
	);
}
