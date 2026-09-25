import { useCallback, useEffect, useState } from "react";
import { browserSupportsWebAuthn, startAuthentication } from "@simplewebauthn/browser";
import type { PublicKeyCredentialRequestOptionsJSON } from "@simplewebauthn/browser";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowRight, BookOpen, KeyRound, Layers3, RefreshCw, ShieldCheck, Sparkles, Swords } from "lucide-react";
import { API_URL, api } from "../lib/api";
import { BrandMark } from "../components/BrandMark";
import { PackOpening } from "../components/PackOpening";
import { PackVisual } from "../components/PackVisual";
import { SiteFooter } from "../components/SiteFooter";
import type { PackOpening as PackOpeningData } from "../lib/types";

type AuthMode = "login" | "register";
type CaptchaChallenge = { id: string; svg: string; expiresInSeconds: number };
type OAuthProvider = "google" | "discord";
type OAuthProviders = Record<OAuthProvider, { enabled: boolean }>;

type DemoPackCard = {
	rarity: "MYTHIC";
	title: string;
	imageUrl: string | null;
	attack: number;
	defense: number;
	power: number;
};
type DemoPackPayload = {
	generatedAt: string;
	refreshesAt: string;
	cards: DemoPackCard[];
};

function toDemoOpening(payload: DemoPackPayload): PackOpeningData {
	const seed = Date.parse(payload.generatedAt).toString(36);
	return {
		id: `demo-${seed}`,
		bestRarity: "MYTHIC",
		cards: payload.cards.map((card, index) => {
			const localId = `demo-${seed}-${index}`;
			return {
				id: `${localId}-entry`,
				position: index,
				rarity: "MYTHIC",
				cardInstanceId: `${localId}-instance`,
				definition: {
					id: `${localId}-definition`,
					rarity: "MYTHIC",
					attack: card.attack,
					defense: card.defense,
					power: card.power,
					baseValue: "0",
					marketValue: "0",
					imageOverrideUrl: null,
					article: {
						id: `${localId}-article`,
						title: card.title,
						description: null,
						imageUrl: card.imageUrl,
						url: "",
						tags: [],
						avgDailyViews90d: 0,
						avgDailyViews365d: 0,
					},
				},
			};
		}),
	};
}

export function LoginPage() {
	const [mode, setMode] = useState<AuthMode>("login");
	const [error, setError] = useState("");
	const [rememberMe, setRememberMe] = useState(false);
	const [passkeyPending, setPasskeyPending] = useState(false);
	const [captcha, setCaptcha] = useState<CaptchaChallenge | null>(null);
	const [captchaAnswer, setCaptchaAnswer] = useState("");
	const [captchaLoading, setCaptchaLoading] = useState(false);
	const [captchaError, setCaptchaError] = useState("");
	const [ageConfirmed, setAgeConfirmed] = useState(false);
	const [demoOpeningVisible, setDemoOpeningVisible] = useState(false);
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const providers = useQuery({
		queryKey: ["auth-providers"],
		queryFn: () => api<OAuthProviders>("/auth/providers"),
		staleTime: 5 * 60_000,
		retry: 1,
	});
	const demoPack = useQuery({
		queryKey: ["public-demo-pack"],
		queryFn: () => api<DemoPackPayload>("/public/demo-pack"),
		staleTime: 55 * 60_000,
		refetchInterval: 60 * 60_000,
		refetchOnWindowFocus: false,
		retry: 1,
	});
	const demoOpening = demoPack.data?.cards.length === 4 ? toDemoOpening(demoPack.data) : null;
	const demoReady = demoOpening !== null;
	const googleEnabled = providers.data?.google.enabled === true;
	const discordEnabled = providers.data?.discord.enabled === true;
	const hasOAuthProvider = googleEnabled || discordEnabled;
	const loadCaptcha = useCallback(async (purpose: AuthMode, options: { preserveError?: boolean } = {}) => {
		setCaptchaLoading(true);
		if (!options.preserveError) setCaptchaError("");
		try {
			const challenge = await api<CaptchaChallenge>(`/auth/captcha?purpose=${purpose}`);
			setCaptcha(challenge);
			setCaptchaAnswer("");
		} catch (cause) {
			setCaptcha(null);
			setCaptchaError(cause instanceof Error ? cause.message : "Impossible de charger la vérification anti-bot.");
		} finally {
			setCaptchaLoading(false);
		}
	}, []);

	useEffect(() => {
		void loadCaptcha(mode);
	}, [loadCaptcha, mode]);

	useEffect(() => {
		const params = new URLSearchParams(window.location.search);
		const code = params.get("oauth_error");
		if (!code) return;
		const provider = params.get("provider");
		const label = provider === "discord" ? "Discord" : provider === "google" ? "Google" : "Le fournisseur";
		const messages: Record<string, string> = {
			provider_disabled: `${label} n’est pas encore configuré sur WikiCard.`,
			oauth_cancelled: `Connexion ${label} annulée.`,
			oauth_invalid_state: "La demande de connexion a expiré. Réessayez.",
			oauth_email_unverified: `Votre adresse e-mail ${label} doit être vérifiée avant de continuer.`,
			oauth_not_registered: `Aucun compte WikiCard n’est associé à ce compte ${label}. Passez par l’onglet Inscription.`,
			oauth_age_required: "Confirmez avoir au moins 18 ans avant de créer un compte.",
			oauth_account_unavailable: "Ce compte WikiCard n’est pas disponible.",
			oauth_provider_already_linked: `Un autre compte ${label} est déjà lié à ce compte WikiCard.`,
			oauth_failed: `La connexion avec ${label} a échoué. Réessayez.`,
		};
		setError(messages[code] ?? "La connexion externe a échoué.");
		window.history.replaceState({}, "", window.location.pathname + window.location.hash);
	}, []);

	const mutation = useMutation({
		mutationFn: async (form: FormData) => {
			const humanProof = { captchaId: captcha?.id, captchaAnswer, website: String(form.get("website") ?? "") };
			if (mode === "login")
				return api("/auth/login", {
					method: "POST",
					body: JSON.stringify({ identifier: form.get("identifier"), password: form.get("password"), rememberMe, ...humanProof }),
				});
			return api("/auth/register", {
				method: "POST",
				body: JSON.stringify({
					username: form.get("username"),
					email: form.get("email"),
					password: form.get("password"),
					rememberMe,
					ageConfirmed,
					...humanProof,
				}),
			});
		},
		onSuccess: async () => {
			await queryClient.invalidateQueries({ queryKey: ["me"] });
			await navigate({ to: "/play" });
		},
		onError: (err) => {
			const message = err instanceof Error ? err.message : "Connexion impossible";
			if (/captcha|anti-bot|validation trop rapide/i.test(message)) {
				setCaptchaError(message);
				setError("");
			} else {
				setError(message);
			}
			void loadCaptcha(mode, { preserveError: /captcha|anti-bot|validation trop rapide/i.test(message) });
		},
	});

	async function loginWithPasskey() {
		setError("");
		if (!window.isSecureContext) {
			setError("Les passkeys nécessitent une connexion HTTPS sécurisée.");
			return;
		}
		setPasskeyPending(true);
		try {
			const { flowId, options } = await api<{ flowId: string; options: PublicKeyCredentialRequestOptionsJSON }>("/auth/passkey/options", { method: "POST" });
			const response = await startAuthentication({ optionsJSON: options });
			await api("/auth/passkey/verify", { method: "POST", body: JSON.stringify({ flowId, response, rememberMe }) });
			await queryClient.invalidateQueries({ queryKey: ["me"] });
			await navigate({ to: "/play", replace: true });
		} catch (cause) {
			if (cause instanceof DOMException && cause.name === "NotAllowedError") {
				setError("Aucune passkey n’a été sélectionnée, ou la demande a été annulée.");
			} else if (cause instanceof DOMException && cause.name === "SecurityError") {
				setError("Cette passkey n’est pas valide pour ce domaine. Utilisez cards.alexistb.com.");
			} else {
				setError(cause instanceof Error ? cause.message : "Connexion par passkey impossible");
			}
		} finally {
			setPasskeyPending(false);
		}
	}

	function continueWithOAuth(provider: OAuthProvider) {
		if (!providers.data?.[provider].enabled) return;
		if (mode === "register" && !ageConfirmed) {
			setError("Confirmez avoir au moins 18 ans avant de créer un compte.");
			return;
		}
		setError("");
		const params = new URLSearchParams({
			intent: mode,
			rememberMe: rememberMe ? "1" : "0",
			ageConfirmed: mode === "register" && ageConfirmed ? "1" : "0",
		});
		window.location.assign(`${API_URL}/auth/oauth/${provider}/start?${params.toString()}`);
	}

	function changeMode(nextMode: AuthMode) {
		if (mutation.isPending || nextMode === mode) return;
		setMode(nextMode);
		setError("");
		setCaptchaError("");
		setAgeConfirmed(false);
		mutation.reset();
	}

	function focusForm(nextMode?: AuthMode) {
		if (nextMode) changeMode(nextMode);
		const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		document.getElementById("auth-entry")?.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
		window.setTimeout(() => document.querySelector<HTMLInputElement>("#auth-entry input")?.focus({ preventScroll: true }), reducedMotion ? 0 : 250);
	}

	return (
		<div className="landing-page" id="top">
			<header className="landing-header">
				<a className="landing-brand" href="#top" aria-label="WikiCard, retour en haut de page">
					<BrandMark wordmark />
				</a>
				<nav aria-label="Navigation de la page">
					<a href="#pack-demo">Pack démo</a>
					<a href="#concept">Le concept</a>
					<a href="#comment-jouer">Comment jouer</a>
				</nav>
				<button type="button" className="landing-header-cta" onClick={() => focusForm("register")}>
					Commencer <ArrowRight size={16} />
				</button>
			</header>

			<main>
				<section className="landing-hero" aria-labelledby="landing-title">
					<div className="landing-hero-copy">
						<h1 id="landing-title">
							Le monde entier
							<br /> tient dans <em>vos cartes.</em>
						</h1>
						<p>Une découverte peut devenir votre prochaine carte. Ouvrez des packs inspirés de Wikipédia, composez votre collection et défiez d’autres joueurs.</p>
						<div className="landing-hero-points" aria-label="Points forts">
							<span>
								<Sparkles size={17} /> Chaque pack, une découverte
							</span>
							<span>
								<Swords size={17} /> Votre collection prend vie
							</span>
						</div>
						<div className="landing-hero-actions">
							<button type="button" onClick={() => focusForm("register")}>
								Créer ma collection <ArrowRight size={17} />
							</button>
							<a href="#pack-demo">
								<Sparkles size={16} /> Ouvrir un pack d’exemple
							</a>
						</div>
						<div className="landing-card-scene" aria-hidden="true">
							<div className="landing-scene-halo" />
							<div className="landing-show-card landing-show-card-back">
								<span>WIKICARD</span>
								<BrandMark compact />
							</div>
							<div className="landing-show-card landing-show-card-front">
								<div className="landing-show-card-top">
									<span>WIKICARD</span>
									<span>01 / ∞</span>
								</div>
								<div className="landing-show-card-art">
									<BookOpen size={70} strokeWidth={1.1} />
									<span className="landing-art-orbit landing-art-orbit-one" />
									<span className="landing-art-orbit landing-art-orbit-two" />
								</div>
								<div className="landing-show-card-info">
									<small>UNE HISTOIRE À DÉCOUVRIR</small>
									<strong>
										Le savoir
										<br />
										en main.
									</strong>
									<span>Découvrir · Collectionner · Jouer</span>
								</div>
							</div>
							<div className="landing-scene-stamp">
								<Sparkles size={16} />
								<span>À VOUS DE JOUER</span>
							</div>
						</div>
					</div>

					<form
						id="auth-entry"
						className="auth-form landing-auth-form"
						onSubmit={(event) => {
							event.preventDefault();
							setError("");
							mutation.mutate(new FormData(event.currentTarget));
						}}>
						<div className="landing-auth-heading">
							<h2>{mode === "login" ? "Reprenez votre partie." : "Créez votre collection."}</h2>
							<p>{mode === "login" ? "Connectez-vous pour retrouver vos cartes." : "Quelques secondes pour entrer dans le jeu."}</p>
						</div>
						<div className="landing-auth-switch" role="group" aria-label="Mode de connexion">
							<button
								type="button"
								aria-pressed={mode === "login"}
								className={mode === "login" ? "active" : ""}
								disabled={mutation.isPending}
								onClick={() => changeMode("login")}>
								Connexion
							</button>
							<button
								type="button"
								aria-pressed={mode === "register"}
								className={mode === "register" ? "active" : ""}
								disabled={mutation.isPending}
								onClick={() => changeMode("register")}>
								Inscription
							</button>
						</div>
						{mode === "register" && (
							<label className="landing-age-confirm">
								<input type="checkbox" checked={ageConfirmed} onChange={(event) => setAgeConfirmed(event.target.checked)} required />
								<span>
									Je confirme avoir au moins 18 ans.
									<small>Les cartes peuvent porter sur des sujets encyclopédiques sensibles.</small>
								</span>
							</label>
						)}
						{hasOAuthProvider && (
							<>
								<div className="landing-oauth" aria-label={mode === "login" ? "Connexion avec un service externe" : "Création de compte avec un service externe"}>
									{googleEnabled && (
										<button
											type="button"
											className="landing-oauth-button google"
											onClick={() => continueWithOAuth("google")}
											disabled={mode === "register" && !ageConfirmed}>
											<svg className="oauth-logo" width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
												<path fill="#4285F4" d="M17.64 9.205c0-.638-.057-1.252-.164-1.841H9v3.482h4.844a4.14 4.14 0 0 1-1.797 2.716v2.258h2.909c1.702-1.567 2.684-3.875 2.684-6.615Z" />
												<path fill="#34A853" d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.909-2.258c-.806.54-1.835.858-3.047.858-2.344 0-4.328-1.584-5.037-3.714H.956v2.332A9 9 0 0 0 9 18Z" />
												<path fill="#FBBC05" d="M3.963 10.706A5.41 5.41 0 0 1 3.682 9c0-.592.102-1.167.281-1.706V4.962H.956A9 9 0 0 0 0 9c0 1.45.347 2.824.956 4.038l3.007-2.332Z" />
												<path fill="#EA4335" d="M9 3.58c1.322 0 2.508.455 3.442 1.346l2.582-2.582C13.463.891 11.426 0 9 0A9 9 0 0 0 .956 4.962l3.007 2.332C4.672 5.164 6.656 3.58 9 3.58Z" />
											</svg>
											<span>{mode === "login" ? "Continuer avec Google" : "Créer avec Google"}</span>
										</button>
									)}
									{discordEnabled && (
										<button
											type="button"
											className="landing-oauth-button discord"
											onClick={() => continueWithOAuth("discord")}
											disabled={mode === "register" && !ageConfirmed}>
											<svg className="oauth-logo" width="20" height="20" viewBox="0 0 127.14 96.36" aria-hidden="true">
												<path fill="#5865F2" d="M107.7 8.07A105.15 105.15 0 0 0 81.47 0a72.06 72.06 0 0 0-3.36 6.83 97.68 97.68 0 0 0-29.11 0A72.37 72.37 0 0 0 45.64 0a105.89 105.89 0 0 0-26.25 8.09C2.79 32.65-1.71 56.6.54 80.21a105.73 105.73 0 0 0 32.17 16.15 77.7 77.7 0 0 0 6.89-11.17 68.42 68.42 0 0 1-10.85-5.18c.91-.66 1.8-1.34 2.66-2a75.57 75.57 0 0 0 64.32 0c.87.71 1.76 1.39 2.66 2a68.68 68.68 0 0 1-10.87 5.19 77.25 77.25 0 0 0 6.89 11.17 105.25 105.25 0 0 0 32.19-16.14c2.64-27.38-4.51-51.11-18.9-72.16ZM42.45 65.69C36.18 65.69 31 59.9 31 52.78S36 39.87 42.45 39.87 54 45.71 53.89 52.78c0 7.12-5.08 12.91-11.44 12.91Zm42.24 0c-6.27 0-11.44-5.79-11.44-12.91s5-12.91 11.44-12.91 11.54 5.84 11.44 12.91c0 7.12-5.08 12.91-11.44 12.91Z" />
											</svg>
											<span>{mode === "login" ? "Continuer avec Discord" : "Créer avec Discord"}</span>
										</button>
									)}
								</div>
								<div className="landing-auth-divider">
									<span>ou avec {mode === "login" ? "vos identifiants" : "votre e-mail"}</span>
								</div>
							</>
						)}
						<div className="landing-auth-fields">
							{mode === "register" && (
								<label>
									Pseudo
									<input name="username" autoComplete="username" minLength={3} required placeholder="Votre pseudo" />
								</label>
							)}
							{mode === "register" && (
								<label>
									Adresse e-mail
									<input name="email" type="email" autoComplete="email" required placeholder="vous@exemple.fr" />
								</label>
							)}
							{mode === "login" && (
								<label>
									E-mail ou pseudo
									<input name="identifier" autoComplete="username" required placeholder="Votre e-mail ou pseudo" />
								</label>
							)}
							<label>
								Mot de passe
								<input
									name="password"
									type="password"
									autoComplete={mode === "login" ? "current-password" : "new-password"}
									minLength={mode === "register" ? 10 : 1}
									required
									placeholder={mode === "register" ? "10 caractères minimum" : "Votre mot de passe"}
								/>
							</label>
						</div>
						<input className="auth-honeypot" name="website" type="text" tabIndex={-1} autoComplete="off" aria-hidden="true" />
						<div className={`landing-captcha ${captchaError ? "has-error" : ""}`} aria-label="Vérification anti-bot">
							<div className="landing-captcha-intro">
								<span className="landing-captcha-shield">
									<ShieldCheck size={15} />
								</span>
								<p>
									<strong>Vérification anti-bot</strong>
									<small>Recopiez les 5 caractères affichés. Insensible à la casse.</small>
								</p>
								<button
									type="button"
									onClick={() => void loadCaptcha(mode)}
									disabled={captchaLoading || mutation.isPending}
									aria-label="Générer un nouveau captcha"
									title="Nouveau captcha">
									<RefreshCw size={14} className={captchaLoading ? "spin" : ""} />
								</button>
							</div>
							<div className="landing-captcha-challenge">
								<div className="landing-captcha-image" aria-label="Code visuel à recopier">
									{captcha ? (
										<img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(captcha.svg)}`} alt="" />
									) : (
										<span className="captcha-placeholder">{captchaLoading ? "Chargement…" : "Indisponible"}</span>
									)}
								</div>
								<input
									className="landing-captcha-input"
									value={captchaAnswer}
									onChange={(event) => {
										setCaptchaAnswer(event.target.value);
										if (captchaError) setCaptchaError("");
									}}
									autoComplete="off"
									autoCapitalize="characters"
									spellCheck={false}
									maxLength={5}
									required
									disabled={!captcha || captchaLoading}
									aria-label="Code du captcha"
									placeholder="Code"
								/>
							</div>
							{captchaError && (
								<small className="landing-captcha-error" role="alert">
									{captchaError}
								</small>
							)}
						</div>
						<label className="landing-remember">
							<input type="checkbox" checked={rememberMe} onChange={(event) => setRememberMe(event.target.checked)} />
							<span>
								Rester connecté <small>30 jours sur cet appareil</small>
							</span>
						</label>
						{error && (
							<div className="form-error" role="alert">
								{error}
							</div>
						)}
						<button
							className="landing-auth-submit"
							type="submit"
							disabled={mutation.isPending || captchaLoading || !captcha || !captchaAnswer.trim() || (mode === "register" && !ageConfirmed)}>
							{mutation.isPending ? "Un instant…" : mode === "login" ? "Entrer dans WikiCard" : "Créer mon compte"}
							<ArrowRight size={19} />
						</button>
						{mode === "login" && browserSupportsWebAuthn() && (
							<button className="landing-passkey-button" type="button" onClick={() => void loginWithPasskey()} disabled={mutation.isPending || passkeyPending}>
								<KeyRound size={17} />
								{passkeyPending ? "Vérification de la passkey…" : "Se connecter avec une passkey"}
							</button>
						)}
						<p className="landing-auth-note">
							{mode === "login" ? (
								"Votre collection vous attend. Reprenez là où vous en étiez."
							) : (
								<>
									Quelle que soit la méthode choisie, créer un compte signifie accepter les <Link to="/terms">conditions d’utilisation</Link>, les{" "}
									<Link to="/community-rules">règles de la communauté</Link> et reconnaître avoir lu la <Link to="/privacy">politique de confidentialité</Link>.
								</>
							)}
						</p>
					</form>
				</section>

				<section className="landing-pack-demo landing-pack-demo-real" id="pack-demo" aria-labelledby="pack-demo-title">
					<div className="landing-pack-demo-copy">
						<span className="landing-section-index">PACK DÉMO</span>
						<h2 id="pack-demo-title">
							Tu veux essayer
							<br />
							<em>un opening ?</em>
						</h2>
						<p>
							Lance une vraie ouverture WikiCard avec les mêmes animations que dans le jeu. Le pack démo utilise quatre cartes mythiques qui changent régulièrement.
						</p>
						<button type="button" onClick={() => setDemoOpeningVisible(true)} disabled={!demoReady}>
							<Sparkles size={17} />
							{demoPack.isLoading ? "Chargement…" : demoPack.isError ? "Pack indisponible" : "Essayer l’ouverture"}
						</button>
					</div>

					<button
						type="button"
						className="landing-demo-real-pack"
						onClick={() => setDemoOpeningVisible(true)}
						disabled={!demoReady}
						aria-label="Essayer l’ouverture du pack démo">
						<PackVisual cards={4} action={demoPack.isLoading ? "CHARGEMENT" : "OUVRIR"} />
					</button>
				</section>

				{demoOpeningVisible && demoOpening && (
					<PackOpening
						opening={demoOpening}
						onClose={() => setDemoOpeningVisible(false)}
						onContinue={() => undefined}
						canContinue={false}
						continuePending={false}
						demoMode
						onCreateAccount={() => {
							setDemoOpeningVisible(false);
							window.setTimeout(() => focusForm("register"), 0);
						}}
					/>
				)}

				<section className="landing-features" id="concept" aria-labelledby="features-title">
					<div className="landing-section-heading">
						<span className="landing-section-index">01 / LE CONCEPT</span>
						<h2 id="features-title">
							La curiosité devient
							<br />
							<em>votre meilleur atout.</em>
						</h2>
						<p>Un jeu de collection où chaque carte ouvre une porte vers une nouvelle histoire.</p>
					</div>
					<div className="landing-feature-grid">
						<article>
							<span className="landing-feature-icon">
								<BookOpen size={25} />
							</span>
							<span className="landing-feature-number">01</span>
							<h3>Explorez</h3>
							<p>Découvrez des sujets venus de l’encyclopédie, au hasard de vos ouvertures.</p>
						</article>
						<article>
							<span className="landing-feature-icon">
								<Layers3 size={25} />
							</span>
							<span className="landing-feature-number">02</span>
							<h3>Collectionnez</h3>
							<p>Réunissez vos cartes, trouvez les plus rares et bâtissez un jeu à votre image.</p>
						</article>
						<article>
							<span className="landing-feature-icon">
								<Swords size={25} />
							</span>
							<span className="landing-feature-number">03</span>
							<h3>Affrontez</h3>
							<p>Donnez vie à votre collection lors de duels contre d’autres joueurs.</p>
						</article>
					</div>
				</section>

				<section className="landing-how" id="comment-jouer" aria-labelledby="how-title">
					<div className="landing-how-copy">
						<span className="landing-section-index">02 / COMMENT JOUER</span>
						<h2 id="how-title">
							Ouvrez. Découvrez.
							<br />
							<em>Faites-en une histoire.</em>
						</h2>
						<p>Vos premières cartes ne sont que le début. À vous de choisir celles que vous gardez, échangez ou emmenez au combat.</p>
						<button type="button" onClick={() => focusForm("register")}>
							Créer ma collection <ArrowRight size={18} />
						</button>
					</div>
					<div className="landing-how-list">
						<div>
							<span>01</span>
							<p>
								<strong>Créez votre compte</strong>
								<small>Votre espace de jeu est prêt en quelques instants.</small>
							</p>
						</div>
						<div>
							<span>02</span>
							<p>
								<strong>Ouvrez un pack</strong>
								<small>Chaque ouverture révèle de nouvelles cartes.</small>
							</p>
						</div>
						<div>
							<span>03</span>
							<p>
								<strong>Jouez à votre façon</strong>
								<small>Collection, marché et combats vous attendent.</small>
							</p>
						</div>
					</div>
				</section>

				<section className="landing-seo-copy" aria-labelledby="wikicard-explained-title">
					<div className="landing-seo-intro">
						<span className="landing-section-index">03 / WIKICARD EN DÉTAIL</span>
						<h2 id="wikicard-explained-title">Un jeu de cartes à collectionner construit autour du savoir.</h2>
						<p>
							WikiCard transforme des sujets issus de Wikipédia francophone en cartes jouables. Le but n’est pas seulement de compléter une collection : chaque
							ouverture de pack fait découvrir un article, puis vos cartes servent à composer des decks, participer au marché et affronter d’autres joueurs.
						</p>
					</div>
					<div className="landing-seo-grid">
						<article>
							<h3>Des cartes inspirées de Wikipédia</h3>
							<p>
								Les cartes s’appuient sur des articles encyclopédiques, leurs descriptions et leurs métadonnées, avec un lien vers la source pour continuer à
								explorer le sujet.
							</p>
						</article>
						<article>
							<h3>Un TCG jouable dans le navigateur</h3>
							<p>
								Aucune installation n’est nécessaire pour commencer : ouvrez vos packs, gérez votre collection, créez un deck de cinq cartes et lancez des duels au
								tour par tour.
							</p>
						</article>
						<article>
							<h3>Collection, guildes et marché</h3>
							<p>
								Comparez vos collections entre membres d’une guilde, progressez grâce aux quêtes et mettez des cartes aux enchères avec les crédits virtuels du jeu.
							</p>
						</article>
						<article>
							<h3>Un projet indépendant</h3>
							<p>
								WikiCard est un projet indépendant et n’est pas affilié à Wikimedia Foundation. Les contenus encyclopédiques et leurs médias restent soumis aux
								licences de leurs sources.
							</p>
						</article>
					</div>
				</section>
			</main>
			<SiteFooter />
		</div>
	);
}
