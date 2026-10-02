import { useEffect, useMemo, useState } from "react";
import { ShieldCheck, XCircle } from "lucide-react";
import { api } from "../lib/api";

type AuthorizePayload = {
	client_id: string;
	redirect_uri: string;
	response_type: "code";
	scope: "collection:read";
	state: string;
	code_challenge: string;
	code_challenge_method: "S256";
	subject_id: string;
	destination_account: string;
	export_hash: string;
};

export function CollectionAuthorizationPage() {
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [preview, setPreview] = useState<{ clientHost: string; scope: "collection:read"; codeExpiresIn: number } | null>(null);
	const [checking, setChecking] = useState(true);
	const request = useMemo(() => {
		const params = new URLSearchParams(window.location.search);
		const value = {
			client_id: params.get("client_id"),
			redirect_uri: params.get("redirect_uri"),
			response_type: params.get("response_type"),
			scope: params.get("scope"),
			state: params.get("state"),
			code_challenge: params.get("code_challenge"),
			code_challenge_method: params.get("code_challenge_method"),
			subject_id: params.get("subject_id"),
			destination_account: params.get("destination_account"),
			export_hash: params.get("export_hash"),
		};
		if (Object.values(value).some((entry) => !entry)) return null;
		if (value.response_type !== "code" || value.scope !== "collection:read" || value.code_challenge_method !== "S256") return null;
		return value as AuthorizePayload;
	}, []);

	useEffect(() => {
		if (!request) {
			setChecking(false);
			return;
		}
		void api<{ clientHost: string; scope: "collection:read"; codeExpiresIn: number }>("/collection-transfer/authorize/preview", {
			method: "POST",
			body: JSON.stringify(request),
		})
			.then((result) => {
				setPreview(result);
				setError("");
			})
			.catch((cause) => {
				setPreview(null);
				setError(cause instanceof Error ? cause.message : "Demande d’autorisation invalide.");
			})
			.finally(() => setChecking(false));
	}, [request]);

	async function authorize() {
		if (!request || !preview) return;
		setBusy(true);
		setError("");
		try {
			const result = await api<{ redirectUrl: string }>("/collection-transfer/authorize", {
				method: "POST",
				body: JSON.stringify(request),
			});
			window.location.assign(result.redirectUrl);
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : "Impossible d’autoriser cette application.");
			setBusy(false);
		}
	}

	return (
		<div className="page collection-authorization-page">
			<section className="wc-panel collection-authorization-card">
				<div className="collection-authorization-icon"><ShieldCheck size={28} /></div>
				<span className="eyebrow">PROTOCOLE COLLECTION PORTABLE</span>
				<h1>Autoriser l’accès à votre collection</h1>
				{request && preview ? (
					<>
						<p>
							<strong>{preview.clientHost}</strong> demande une preuve récente de votre collection WikiCard afin de vérifier que le fichier importé vous appartient toujours.
						</p>
						<div className="collection-authorization-summary">
							<span><b>Accès</b><small>Lecture ponctuelle de la collection actuelle</small></span>
							<span><b>Sécurité</b><small>Code court, PKCE S256 et jeton à usage unique</small></span>
							<span><b>Durée</b><small>Autorisation temporaire, sans mot de passe partagé</small></span>
						</div>
						<p className="collection-authorization-note">
							L’application ne reçoit jamais votre mot de passe WikiCard. Elle reçoit uniquement une collection live signée et liée à cette demande précise.
						</p>
						{error && <p className="profile-feedback error" role="alert">{error}</p>}
						<div className="collection-authorization-actions">
							<button type="button" onClick={() => window.location.assign("/profile")} disabled={busy}><XCircle size={17} /> Refuser</button>
							<button type="button" className="wc-button" onClick={authorize} disabled={busy}>{busy ? "Autorisation…" : "Autoriser une fois"}</button>
						</div>
					</>
				) : checking ? (
					<p>Vérification de la demande d’autorisation…</p>
				) : (
					<p className="profile-feedback error">{error || "La demande d’autorisation est incomplète ou invalide."}</p>
				)}
			</section>
		</div>
	);
}
