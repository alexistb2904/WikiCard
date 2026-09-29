import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { browserSupportsWebAuthn, startRegistration } from "@simplewebauthn/browser";
import type { PublicKeyCredentialCreationOptionsJSON } from "@simplewebauthn/browser";
import { BellOff, BellRing, Download, Eye, Info, KeyRound, ShieldCheck, Smartphone, Trash2, Upload, UserRound } from "lucide-react";
import { api } from "../lib/api";
import {
	disablePushNotifications,
	enablePushNotifications,
	getPushNotificationState,
	getPwaInstallState,
	promptPwaInstall,
	subscribePushState,
	subscribePwaInstall,
	type PushNotificationState,
} from "../lib/pwa";
import { ProfileShowcaseEditor } from "../components/ProfileShowcaseEditor";

type Me = {
	username: string;
	email: string;
	createdAt: string;
	passwordEnabled: boolean;
	role: "USER" | "VIP" | "ADMIN";
	publicAvatarVisible: boolean;
	adminLeaderboardVisible: boolean;
};
type Passkey = { id: string; createdAt: string; lastUsedAt: string | null };
type ExternalCollectionLink = {
	id: string;
	issuer: string;
	subjectId: string;
	subjectUsername: string;
	lastVerifiedAt: string;
	sourceIssuedAt: string;
	cardCount: number;
};

export function ProfilePage() {
	const qc = useQueryClient();
	const navigate = useNavigate();
	const { data: me } = useQuery({ queryKey: ["me"], queryFn: () => api<Me>("/me") });
	const { data: passkeys } = useQuery({ queryKey: ["passkeys"], queryFn: () => api<Passkey[]>("/me/passkeys") });
	const { data: externalCollections } = useQuery({ queryKey: ["external-collections"], queryFn: () => api<ExternalCollectionLink[]>("/me/collection/import/links") });
	const [message, setMessage] = useState("");
	const [error, setError] = useState("");
	const [busy, setBusy] = useState(false);
	const [confirmDelete, setConfirmDelete] = useState(false);
	const [pwaState, setPwaState] = useState(() => getPwaInstallState());
	const [pushState, setPushState] = useState<PushNotificationState>("unsupported");
	const [showCollectionProtocolInfo, setShowCollectionProtocolInfo] = useState(false);
	const collectionImportInput = useRef<HTMLInputElement>(null);

	useEffect(() => subscribePwaInstall(() => setPwaState(getPwaInstallState())), []);
	useEffect(() => {
		const params = new URLSearchParams(window.location.search);
		const result = params.get("collection_import");
		if (result === "linked") {
			setMessage("Collection externe vérifiée et liée à votre compte.");
			void qc.invalidateQueries({ queryKey: ["external-collections"] });
		} else if (result === "failed") {
			setError("La vérification de la collection externe a échoué ou a expiré.");
		}
		if (result) {
			params.delete("collection_import");
			const suffix = params.toString();
			window.history.replaceState({}, "", `${window.location.pathname}${suffix ? `?${suffix}` : ""}`);
		}
	}, [qc]);
	useEffect(() => {
		const refresh = () =>
			void getPushNotificationState()
				.then(setPushState)
				.catch(() => setPushState("unsupported"));
		refresh();
		return subscribePushState(refresh);
	}, []);

	async function run(action: () => Promise<void>) {
		setBusy(true);
		setError("");
		setMessage("");
		try {
			await action();
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : "Une erreur est survenue.");
		} finally {
			setBusy(false);
		}
	}

	function changeName(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const form = event.currentTarget;
		const username = String(new FormData(form).get("username") ?? "").trim();
		void run(async () => {
			await api("/me/username", { method: "PATCH", body: JSON.stringify({ username }) });
			await qc.invalidateQueries({ queryKey: ["me"] });
			setMessage("Votre pseudo a été modifié.");
		});
	}

	function changePassword(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const form = event.currentTarget;
		const values = new FormData(form);
		const currentPassword = String(values.get("currentPassword") ?? "");
		const newPassword = String(values.get("newPassword") ?? "");
		if (newPassword !== values.get("confirmPassword")) {
			setError("Les nouveaux mots de passe ne correspondent pas.");
			return;
		}
		void run(async () => {
			await api("/me/password", { method: "PATCH", body: JSON.stringify({ currentPassword, newPassword }) });
			form.reset();
			setMessage(me?.passwordEnabled ? "Votre mot de passe a été modifié." : "Un mot de passe WikiCard a été ajouté à votre compte.");
			await qc.invalidateQueries({ queryKey: ["me"] });
		});
	}

	function addPasskey(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const form = event.currentTarget;
		const password = String(new FormData(form).get("password") ?? "");
		void run(async () => {
			const { flowId, options } = await api<{ flowId: string; options: PublicKeyCredentialCreationOptionsJSON }>("/me/passkeys/options", {
				method: "POST",
				body: JSON.stringify({ password }),
			});
			const response = await startRegistration({ optionsJSON: options });
			await api("/me/passkeys/verify", { method: "POST", body: JSON.stringify({ flowId, response }) });
			form.reset();
			await qc.invalidateQueries({ queryKey: ["passkeys"] });
			setMessage("Passkey ajoutée. Vous pouvez maintenant l’utiliser pour vous connecter.");
		});
	}

	function installPwa() {
		void run(async () => {
			const outcome = await promptPwaInstall();
			if (outcome === "accepted") setMessage("WikiCard a été ajoutée à votre appareil.");
			else if (outcome === "dismissed") setMessage("Installation annulée.");
			else setMessage("Utilisez le menu d’installation de votre navigateur pour ajouter WikiCard.");
		});
	}

	function enablePush() {
		void run(async () => {
			const state = await enablePushNotifications();
			setPushState(state);
			if (state === "subscribed") setMessage("Notifications WikiCard activées sur cet appareil.");
			else if (state === "denied") setError("Les notifications sont bloquées dans les réglages du navigateur.");
		});
	}

	function disablePush() {
		void run(async () => {
			const state = await disablePushNotifications();
			setPushState(state);
			setMessage("Notifications WikiCard désactivées sur cet appareil.");
		});
	}

	function exportCollection() {
		void run(async () => {
			const exported = await api<unknown>("/me/collection/export");
			const blob = new Blob([JSON.stringify(exported, null, 2)], { type: "application/json;charset=utf-8" });
			const url = URL.createObjectURL(blob);
			const link = document.createElement("a");
			link.href = url;
			link.download = `wikicard-collection-${me?.username ?? "collection"}-${new Date().toISOString().slice(0, 10)}.json`;
			document.body.appendChild(link);
			link.click();
			link.remove();
			URL.revokeObjectURL(url);
			setMessage("Votre collection signée a été exportée.");
		});
	}

	function importCollectionFile(event: ChangeEvent<HTMLInputElement>) {
		const file = event.currentTarget.files?.[0];
		event.currentTarget.value = "";
		if (!file) return;
		void run(async () => {
			if (file.size > 8 * 1024 * 1024) throw new Error("Le fichier dépasse la limite de 8 Mo.");
			let exported: unknown;
			try {
				exported = JSON.parse(await file.text());
			} catch {
				throw new Error("Le fichier sélectionné n’est pas un export JSON valide.");
			}
			const result = await api<{
				status: "AUTHORIZATION_REQUIRED";
				issuer: string;
				issuerName: string;
				subjectUsername: string;
				cardCount: number;
				authorizationUrl: string;
				expiresIn: number;
			}>("/me/collection/import/start", { method: "POST", body: JSON.stringify(exported) });
			window.location.assign(result.authorizationUrl);
		});
	}

	function unlinkCollection(id: string) {
		void run(async () => {
			await api(`/me/collection/import/links/${id}`, { method: "DELETE" });
			await qc.invalidateQueries({ queryKey: ["external-collections"] });
			setMessage("Collection externe déliée.");
		});
	}

	function updatePrivacy(preference: "publicAvatarVisible" | "adminLeaderboardVisible", value: boolean) {
		void run(async () => {
			await api("/me/privacy", { method: "PATCH", body: JSON.stringify({ [preference]: value }) });
			await qc.invalidateQueries({ queryKey: ["me"] });
			setMessage(
				preference === "publicAvatarVisible"
					? value
						? "Votre photo est maintenant visible publiquement."
						: "Votre photo est maintenant masquée publiquement."
					: value
						? "Votre compte admin apparaît maintenant dans le classement public."
						: "Votre compte admin est maintenant exclu du classement public."
			);
		});
	}

	function deleteAccount(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const password = String(new FormData(event.currentTarget).get("password") ?? "");
		void run(async () => {
			await disablePushNotifications().catch(() => undefined);
			await api("/me", { method: "DELETE", body: JSON.stringify({ password }) });
			qc.clear();
			await navigate({ to: "/login" });
		});
	}

	return (
		<div className="page profile-page">
			<header className="page-header">
				<div>
					<span className="eyebrow">MON COMPTE</span>
					<h1>Profil</h1>
					<p>Gérez votre identité et la sécurité de votre compte.</p>
				</div>
				<UserRound aria-hidden="true" />
			</header>
			{error && (
				<p className="profile-feedback error" role="alert">
					{error}
				</p>
			)}
			{message && (
				<p className="profile-feedback" role="status">
					{message}
				</p>
			)}
			<ProfileShowcaseEditor />
			<div className="profile-grid">
				<section className="wc-panel profile-section">
					<h2>Identité</h2>
					<p>Compte associé à {me?.email ?? "…"}</p>
					<form onSubmit={changeName}>
						<label>
							Pseudo
							<input
								name="username"
								key={me?.username}
								defaultValue={me?.username}
								minLength={3}
								maxLength={24}
								pattern="[\p{L}\p{N}_-]+"
								required
								autoComplete="username"
							/>
						</label>
						<button className="wc-button" disabled={busy}>
							Enregistrer le pseudo
						</button>
					</form>
				</section>
				<section className="wc-panel profile-section profile-collection-export">
					<div className="profile-portable-heading">
						<h2>
							<ShieldCheck size={22} /> Collection portable
						</h2>
						<button
							type="button"
							className="profile-protocol-info-trigger"
							aria-label="Informations sur le protocole de collection portable"
							aria-expanded={showCollectionProtocolInfo}
							onClick={() => setShowCollectionProtocolInfo((value) => !value)}
						>
							<Info size={17} />
						</button>
					</div>
					<p>
						Exportez votre collection dans un format JSON signé et réutilisable par des applications compatibles. L’identité des cartes repose en priorité sur Wikidata.
					</p>
					{showCollectionProtocolInfo && (
						<div className="profile-protocol-info">
							<strong>Intégrer le protocole à un autre site</strong>
							<span>
								Pour ajouter le support de ce protocole de partage contactez <b>alexistb2904</b> sur Discord ou{" "}
								<a href="mailto:wikicard@alexistb.com">wikicard@alexistb.com</a>.
							</span>
							<small>
								Les imports ne sont acceptés que depuis des émetteurs explicitement approuvés par WikiCard. Aucun site externe n’est approuvé pour le moment.
							</small>
						</div>
					)}
					<p className="profile-auth-note">
						La signature permet à un autre site de vérifier que le fichier vient bien de WikiCard et qu’aucune carte n’a été ajoutée ou modifiée après l’export.
					</p>
					<div className="profile-portable-actions">
						<button type="button" className="wc-button" onClick={exportCollection} disabled={busy || !me}>
							<Download size={17} /> Exporter ma collection
						</button>
						<button type="button" onClick={() => collectionImportInput.current?.click()} disabled={busy || !me}>
							<Upload size={17} /> Importer une collection
						</button>
						<input
							ref={collectionImportInput}
							className="profile-portable-file-input"
							type="file"
							accept="application/json,.json"
							onChange={importCollectionFile}
						/>
					</div>
					{externalCollections?.length ? (
						<div className="profile-linked-collections">
							<strong>Collections externes liées</strong>
							{externalCollections.map((link) => (
								<div className="profile-linked-collection" key={link.id}>
									<div>
										<b>{link.subjectUsername}</b>
										<small>
											{new URL(link.issuer).hostname} · {link.cardCount} carte{link.cardCount === 1 ? "" : "s"} · vérifiée le{" "}
											{new Date(link.lastVerifiedAt).toLocaleString("fr-FR")}
										</small>
									</div>
									<button type="button" onClick={() => unlinkCollection(link.id)} disabled={busy}>
										Délier
									</button>
								</div>
							))}
						</div>
					) : (
						<small className="profile-no-linked-collection">Aucune collection externe liée.</small>
					)}
				</section>
				<section className="wc-panel profile-section profile-privacy">
					<h2>
						<Eye size={22} /> Confidentialité
					</h2>
					<p>Choisissez les informations visibles par les autres joueurs.</p>
					<label className="profile-privacy-option">
						<span>
							<strong>Afficher ma photo publiquement</strong>
							<small>Si désactivé, votre avatar est masqué sur les surfaces publiques comme le profil, le classement, le marché et les guildes.</small>
						</span>
						<input
							type="checkbox"
							checked={me?.publicAvatarVisible ?? true}
							disabled={busy || !me}
							onChange={(event) => updatePrivacy("publicAvatarVisible", event.currentTarget.checked)}
						/>
					</label>
					{me?.role === "ADMIN" && (
						<label className="profile-privacy-option profile-admin-ranking-option">
							<span>
								<strong>Apparaître dans le classement public</strong>
								<small>Désactivé par défaut pour les administrateurs afin de ne pas fausser le classement des joueurs.</small>
							</span>
							<input
								type="checkbox"
								checked={me.adminLeaderboardVisible}
								disabled={busy}
								onChange={(event) => updatePrivacy("adminLeaderboardVisible", event.currentTarget.checked)}
							/>
						</label>
					)}
				</section>
				<section className="wc-panel profile-section">
					<h2>Mot de passe</h2>
					<p>
						{me?.passwordEnabled
							? "Choisissez au moins 10 caractères."
							: "Ce compte a été créé avec un fournisseur externe. Vous pouvez ajouter un mot de passe WikiCard si vous le souhaitez."}
					</p>
					<form onSubmit={changePassword}>
						{me?.passwordEnabled && (
							<label>
								Mot de passe actuel
								<input name="currentPassword" type="password" autoComplete="current-password" required />
							</label>
						)}
						<label>
							{me?.passwordEnabled ? "Nouveau mot de passe" : "Créer un mot de passe"}
							<input name="newPassword" type="password" autoComplete="new-password" minLength={10} required />
						</label>
						<label>
							Confirmer le mot de passe
							<input name="confirmPassword" type="password" autoComplete="new-password" minLength={10} required />
						</label>
						<button className="wc-button" disabled={busy}>
							{me?.passwordEnabled ? "Changer le mot de passe" : "Ajouter un mot de passe"}
						</button>
					</form>
				</section>
				<section className="wc-panel profile-section">
					<h2>
						<KeyRound size={22} /> Passkeys
					</h2>
					<p>Connectez-vous avec votre appareil, sans saisir votre mot de passe à chaque fois.</p>
					{passkeys?.length ? (
						<ul className="profile-passkeys">
							{passkeys.map((key, index) => (
								<li key={key.id}>
									<ShieldCheck size={18} /> Passkey {index + 1}
									<small>Ajoutée le {new Date(key.createdAt).toLocaleDateString("fr-FR")}</small>
								</li>
							))}
						</ul>
					) : (
						<p>Aucune passkey enregistrée.</p>
					)}
					{browserSupportsWebAuthn() ? (
						<form onSubmit={addPasskey}>
							{me?.passwordEnabled ? (
								<label>
									Confirmer avec votre mot de passe
									<input name="password" type="password" autoComplete="current-password" required />
								</label>
							) : (
								<p className="profile-auth-note">Votre session issue de Google ou Discord permet d’ajouter une passkey sans mot de passe local.</p>
							)}
							<button className="wc-button" disabled={busy}>
								Ajouter une passkey
							</button>
						</form>
					) : (
						<p>Ce navigateur ne prend pas en charge les passkeys.</p>
					)}
				</section>
				<section className="wc-panel profile-section profile-pwa">
					<h2>
						<Smartphone size={22} /> Application WikiCard
					</h2>
					{pwaState === "installed" ? (
						<p>
							WikiCard est installée sur cet appareil. Le jeu reste connecté au serveur ; seule votre collection déjà enregistrée peut être consultée sans connexion.
						</p>
					) : (
						<p>Installez WikiCard comme une application depuis votre navigateur. Une banderole discrète peut aussi proposer l’installation et se masque en un clic.</p>
					)}
					{pwaState === "available" ? (
						<button type="button" className="wc-button profile-install-button" onClick={installPwa} disabled={busy}>
							<Download size={17} /> Installer WikiCard
						</button>
					) : pwaState === "browser" ? (
						<p className="profile-auth-note">
							L’installation est gérée par votre navigateur. Utilisez son menu « Installer l’application » ou « Ajouter à l’écran d’accueil » lorsqu’il le propose.
						</p>
					) : (
						<p className="profile-auth-note">Mode application actif. Hors connexion, WikiCard vous ramène uniquement vers votre collection enregistrée.</p>
					)}
					<div className="profile-push-control">
						<div>
							<BellRing size={18} />
							<span>
								<strong>Notifications</strong>
								<small>Défis, échanges, guildes, quêtes et marché, même lorsque l’app est fermée.</small>
							</span>
						</div>
						{pushState === "subscribed" ? (
							<button type="button" onClick={disablePush} disabled={busy}>
								<BellOff size={15} /> Désactiver
							</button>
						) : pushState === "available" ? (
							<button type="button" className="wc-button" onClick={enablePush} disabled={busy}>
								<BellRing size={15} /> Activer
							</button>
						) : pushState === "denied" ? (
							<small className="profile-push-blocked">Bloquées par le navigateur</small>
						) : (
							<small className="profile-push-blocked">Non disponibles sur ce navigateur</small>
						)}
					</div>
				</section>
				<section className="wc-panel profile-section profile-danger">
					<h2>
						<Trash2 size={22} /> Supprimer le compte
					</h2>
					<p>Cette action désactive votre compte et retire vos informations d’identification. Elle est définitive.</p>
					{confirmDelete ? (
						<form onSubmit={deleteAccount}>
							{me?.passwordEnabled ? (
								<label>
									Confirmer avec votre mot de passe
									<input name="password" type="password" autoComplete="current-password" required />
								</label>
							) : (
								<p className="profile-auth-note">Aucun mot de passe local n’est défini : votre session actuelle confirme cette action.</p>
							)}
							<div className="profile-danger-actions">
								<button type="button" onClick={() => setConfirmDelete(false)} disabled={busy}>
									Annuler
								</button>
								<button className="wc-button" disabled={busy}>
									Supprimer définitivement
								</button>
							</div>
						</form>
					) : (
						<button type="button" className="profile-delete-trigger" onClick={() => setConfirmDelete(true)}>
							Supprimer mon compte
						</button>
					)}
				</section>
			</div>
		</div>
	);
}
