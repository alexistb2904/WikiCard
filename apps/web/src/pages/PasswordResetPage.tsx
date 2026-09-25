import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, KeyRound } from "lucide-react";
import { BrandMark } from "../components/BrandMark";
import { api } from "../lib/api";
import { validateNewPassword } from "../lib/password-reset";

type PasswordResetPageProps = { mode: "request" | "reset" };

export function PasswordResetPage({ mode }: PasswordResetPageProps) {
	const [token] = useState(() => (mode === "reset" ? (new URLSearchParams(window.location.search).get("token") ?? "") : ""));
	const [pending, setPending] = useState(false);
	const [sent, setSent] = useState(false);
	const [error, setError] = useState("");
	const submitting = useRef(false);
	const navigate = useNavigate();

	useEffect(() => {
		if (mode === "reset" && window.location.search) window.history.replaceState(window.history.state, "", window.location.pathname);
	}, [mode]);

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (submitting.current || sent) return;
		const form = new FormData(event.currentTarget);
		const password = String(form.get("password") ?? "");
		if (mode === "reset") {
			const validation = validateNewPassword(password, String(form.get("confirmation") ?? ""));
			if (validation) {
				setError(validation);
				return;
			}
			if (!token) {
				setError("Ce lien de réinitialisation est invalide.");
				return;
			}
		}
		submitting.current = true;
		setPending(true);
		setError("");
		try {
			if (mode === "request") {
				await api("/auth/request-password-reset", { method: "POST", body: JSON.stringify({ email: String(form.get("email") ?? "").trim() }) });
				setSent(true);
			} else {
				await api("/auth/reset-password", { method: "POST", body: JSON.stringify({ token, password }) });
				await navigate({ to: "/login", replace: true });
			}
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : "La demande n’a pas abouti. Réessayez.");
		} finally {
			submitting.current = false;
			setPending(false);
		}
	}

	return (
		<div className="landing-page password-reset-page">
			<header className="landing-header password-reset-header">
				<Link className="landing-brand" to="/" aria-label="WikiCard, accueil">
					<BrandMark wordmark />
				</Link>
				<Link className="password-reset-back" to="/login">
					<ArrowLeft size={16} /> Connexion
				</Link>
			</header>
			<main className="password-reset-main">
				<div className="password-reset-intro">
					<span className="password-reset-eyebrow">WIKICARD / COMPTE</span>
					<h1>{mode === "request" ? "Retrouvez votre collection." : "Un nouveau mot de passe."}</h1>
					<p>
						{mode === "request"
							? "Indiquez l’adresse e-mail de votre compte. Nous vous enverrons un lien valable 30 minutes."
							: "Choisissez un nouveau mot de passe pour reprendre votre partie."}
					</p>
				</div>
				<form className="auth-form landing-auth-form password-reset-form" onSubmit={(event) => void submit(event)}>
					<div className="landing-auth-topline">
						<span className="landing-auth-spark">
							<KeyRound size={16} />
						</span>{" "}
						ACCÈS AU COMPTE
					</div>
					<div className="landing-auth-heading">
						<h2>{mode === "request" ? "Mot de passe oublié ?" : "Réinitialisation"}</h2>
						<p>{mode === "request" ? "Nous vous aiderons à retrouver l’accès à votre compte." : "10 caractères minimum. Gardez ce mot de passe pour vous."}</p>
					</div>
					{sent ? (
						<p className="password-reset-success" role="status">
							Si ce compte existe, un lien de réinitialisation sera envoyé. Vérifiez aussi vos courriers indésirables.
						</p>
					) : mode === "request" ? (
						<div className="landing-auth-fields">
							<label>
								Adresse e-mail
								<input name="email" type="email" autoComplete="email" maxLength={255} required placeholder="vous@exemple.fr" autoFocus />
							</label>
						</div>
					) : token ? (
						<div className="landing-auth-fields">
							<label>
								Nouveau mot de passe
								<input
									name="password"
									type="password"
									autoComplete="new-password"
									minLength={10}
									maxLength={128}
									required
									placeholder="10 caractères minimum"
									autoFocus
								/>
							</label>
							<label>
								Confirmer le mot de passe
								<input
									name="confirmation"
									type="password"
									autoComplete="new-password"
									minLength={10}
									maxLength={128}
									required
									placeholder="Retapez votre mot de passe"
								/>
							</label>
						</div>
					) : (
						<p className="form-error" role="alert">
							Ce lien de réinitialisation est invalide.
						</p>
					)}
					{error && (
						<p className="form-error" role="alert">
							{error}
						</p>
					)}
					{!sent && (mode === "request" || token) && (
						<button className="landing-auth-submit" type="submit" disabled={pending}>
							{pending ? "Un instant…" : mode === "request" ? "Envoyer le lien" : "Changer le mot de passe"}
							<ArrowRight size={18} />
						</button>
					)}
					<p className="landing-auth-note">
						<Link to="/login">Retour à la connexion</Link>
					</p>
				</form>
			</main>
		</div>
	);
}
