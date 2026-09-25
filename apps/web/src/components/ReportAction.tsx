import { useState, type FormEvent } from "react";
import { CheckCircle2, Flag } from "lucide-react";
import { api } from "../lib/api";
import { Button, Modal } from "./ui";

export type ReportTargetType = "CARD" | "PROFILE" | "MESSAGE";

const reasons = [
	["SPAM", "Spam ou contenu répétitif"],
	["OFFENSIVE", "Contenu offensant"],
	["HATE", "Haine ou discrimination"],
	["HARASSMENT", "Harcèlement"],
	["IMPERSONATION", "Usurpation d’identité"],
	["SEXUAL", "Contenu sexuel inapproprié"],
	["SCAM", "Arnaque ou tentative de fraude"],
	["MISLEADING", "Contenu trompeur"],
	["COPYRIGHT", "Propriété intellectuelle"],
	["OTHER", "Autre"],
] as const;

const targetLabels: Record<ReportTargetType, string> = {
	CARD: "cette carte",
	PROFILE: "ce profil",
	MESSAGE: "ce message",
};

export function ReportAction({
	targetType,
	targetId,
	label = "Signaler",
	compact = false,
	className = "",
}: {
	targetType: ReportTargetType;
	targetId: string;
	label?: string;
	compact?: boolean;
	className?: string;
}) {
	const [open, setOpen] = useState(false);
	const [reason, setReason] = useState<(typeof reasons)[number][0]>("OTHER");
	const [details, setDetails] = useState("");
	const [pending, setPending] = useState(false);
	const [error, setError] = useState("");
	const [sent, setSent] = useState(false);

	function resetAndClose() {
		setOpen(false);
		setError("");
		setSent(false);
		setReason("OTHER");
		setDetails("");
	}

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (pending) return;
		setPending(true);
		setError("");
		try {
			await api("/reports", {
				method: "POST",
				body: JSON.stringify({ targetType, targetId, reason, details: details.trim() || undefined }),
			});
			setSent(true);
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : "Impossible d’envoyer le signalement.");
		} finally {
			setPending(false);
		}
	}

	return (
		<>
			<button
				type="button"
				className={`report-action-trigger ${compact ? "compact" : ""} ${className}`.trim()}
				onClick={() => setOpen(true)}
				title={`Signaler ${targetLabels[targetType]}`}
				aria-label={`Signaler ${targetLabels[targetType]}`}>
				<Flag size={compact ? 13 : 14} />
				{!compact && <span>{label}</span>}
			</button>
			<Modal open={open} onClose={resetAndClose} title={`Signaler ${targetLabels[targetType]}`} className="report-modal">
				{sent ? (
					<div className="report-success">
						<CheckCircle2 size={24} />
						<div>
							<b>Signalement transmis</b>
							<p>Il a été ajouté à la file de modération. Un même contenu ne sera pas ajouté plusieurs fois inutilement.</p>
						</div>
						<Button type="button" onClick={resetAndClose}>
							Fermer
						</Button>
					</div>
				) : (
					<form className="report-form" onSubmit={submit}>
						<p className="report-help">
							Choisissez le motif le plus proche. Vous pouvez ajouter du contexte si nécessaire.
							{targetType === "MESSAGE"
								? " Pour analyser un message, le contexte précédent de cette conversation sur une durée maximale de 24 h est joint au signalement."
								: ""}
						</p>
						<label>
							Motif
							<select value={reason} onChange={(event) => setReason(event.target.value as typeof reason)}>
								{reasons.map(([value, text]) => (
									<option value={value} key={value}>
										{text}
									</option>
								))}
							</select>
						</label>
						<label>
							Détails <small>optionnel</small>
							<textarea
								value={details}
								onChange={(event) => setDetails(event.target.value)}
								maxLength={1200}
								rows={4}
								placeholder="Ajoutez uniquement les éléments utiles à la modération…"
							/>
							<small className="report-counter">{details.length}/1200</small>
						</label>
						{error && (
							<p className="form-error" role="alert">
								{error}
							</p>
						)}
						<div className="report-form-actions">
							<button type="button" onClick={resetAndClose}>
								Annuler
							</button>
							<Button disabled={pending}>{pending ? "Envoi…" : "Envoyer le signalement"}</Button>
						</div>
					</form>
				)}
			</Modal>
		</>
	);
}
