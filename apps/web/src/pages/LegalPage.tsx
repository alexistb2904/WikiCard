import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { ArrowLeft, Cookie, FileText, Scale, ShieldCheck } from "lucide-react";
import { SiteFooter } from "../components/SiteFooter";

export type LegalKind = "privacy" | "data-rights" | "cookies" | "terms" | "legal";

const content: Record<LegalKind, { kicker: string; title: string; icon: typeof ShieldCheck; sections: Array<{ title: string; body: ReactNode }> }> = {
	privacy: {
		kicker: "DONNÉES PERSONNELLES / RGPD",
		title: "Politique de confidentialité",
		icon: ShieldCheck,
		sections: [
			{
				title: "Données traitées",
				body: (
					<p>
						WikiCard traite les données nécessaires au compte et au jeu : e-mail, pseudo, avatar éventuel, données d’authentification et de session, inventaire, decks,
						progression, historique de packs, enchères, combats, guildes, notifications et opérations économiques. Les mots de passe sont stockés sous forme de hash,
						jamais en clair.
					</p>
				),
			},
			{
				title: "Finalités",
				body: (
					<p>
						Ces données servent à créer et sécuriser le compte, fournir les fonctionnalités du jeu, conserver la progression, prévenir les abus, administrer l’économie
						virtuelle, assurer le support et journaliser les actions sensibles d’administration.
					</p>
				),
			},
			{
				title: "Durées & suppression",
				body: (
					<p>
						Les données sont conservées tant que le compte est actif et selon les besoins techniques et de sécurité du service. Une suppression de compte anonymise les
						informations directement identifiantes et révoque les sessions, tout en pouvant conserver un historique de jeu non directement identifiant lorsque cela est
						nécessaire à l’intégrité du service.
					</p>
				),
			},
			{
				title: "Vos droits",
				body: (
					<p>
						Selon la situation, vous pouvez demander l’accès, la rectification, l’effacement, la limitation ou l’opposition au traitement de vos données. Une fonction
						de suppression de compte existe également dans le service. Pour un déploiement public, l’adresse de contact du responsable de traitement doit être
						renseignée dans les mentions légales avant ouverture aux utilisateurs.
					</p>
				),
			},
			{
				title: "Sécurité",
				body: (
					<p>
						Les sessions utilisent des jetons stockés côté serveur sous forme de hash. Les opérations administrateur sensibles sont journalisées avec l’acteur, la
						cible, le motif et, lorsque pertinent, les valeurs avant/après.
					</p>
				),
			},
		],
	},
	"data-rights": {
		kicker: "VOS DROITS / DONNÉES",
		title: "Vos droits & données",
		icon: ShieldCheck,
		sections: [
			{
				title: "Accès",
				body: (
					<p>
						Vous pouvez demander à connaître les données personnelles associées à votre compte ainsi que les principales finalités de leur traitement. Les données de
						jeu directement rattachées au compte peuvent faire partie de cette réponse lorsqu’elles constituent des données personnelles.
					</p>
				),
			},
			{
				title: "Rectification",
				body: (
					<p>
						Les informations de profil incorrectes peuvent être corrigées. Les données purement liées au résultat d’une partie, d’un pack ou d’une transaction ne sont
						pas modifiées librement : une correction opérateur doit préserver l’intégrité du jeu et rester auditée.
					</p>
				),
			},
			{
				title: "Effacement",
				body: (
					<p>
						La suppression de compte anonymise les identifiants directs, révoque les accès et rend le compte définitivement non réactivable. Certains historiques
						peuvent rester conservés sous identifiant anonymisé lorsqu’ils sont nécessaires à la cohérence du marché, des combats, de la sécurité ou des journaux
						techniques.
					</p>
				),
			},
			{
				title: "Limitation, opposition et portabilité",
				body: (
					<p>
						Selon le traitement concerné et sa base légale, vous pouvez également demander une limitation, vous opposer à certains usages ou exercer un droit à la
						portabilité. Ces droits ne s’appliquent pas tous de la même manière à chaque donnée.
					</p>
				),
			},
			{
				title: "Exercer une demande",
				body: (
					<p>
						Avant ouverture publique du service, l’exploitant doit renseigner un canal de contact dédié dans les mentions légales et la politique de confidentialité.
						Aucun contact juridique fictif n’est publié dans cette version.
					</p>
				),
			},
		],
	},
	cookies: {
		kicker: "TRACEURS / STOCKAGE",
		title: "Cookies & stockage",
		icon: Cookie,
		sections: [
			{
				title: "Cookies nécessaires",
				body: (
					<p>
						WikiCard utilise des cookies de session et de rafraîchissement strictement nécessaires à l’authentification et à la sécurité du compte. Leur blocage peut
						empêcher la connexion ou le maintien de la session.
					</p>
				),
			},
			{
				title: "Préférences locales",
				body: (
					<p>
						Le navigateur peut également conserver localement certaines préférences d’interface, comme les réglages audio. Ces informations servent uniquement au
						fonctionnement attendu de l’application.
					</p>
				),
			},
			{
				title: "Pas de publicité ciblée intégrée",
				body: (
					<p>
						Cette version de WikiCard n’intègre pas de traceur publicitaire ou social nécessitant un consentement marketing. Si de tels outils étaient ajoutés, ils
						devraient être documentés et, lorsque requis, bloqués jusqu’au choix de l’utilisateur.
					</p>
				),
			},
		],
	},
	terms: {
		kicker: "CONDITIONS D’UTILISATION",
		title: "CGU",
		icon: FileText,
		sections: [
			{
				title: "Objet",
				body: (
					<p>
						WikiCard est un jeu de collection autour d’articles encyclopédiques. Les crédits, cartes et autres éléments du jeu sont virtuels et n’ont pas de valeur
						monétaire garantie ni de mécanisme de cash-out.
					</p>
				),
			},
			{
				title: "Compte",
				body: (
					<p>
						L’utilisateur est responsable de la confidentialité de ses identifiants et de l’usage de son compte. Les comportements abusifs, tentatives de fraude,
						automatisations non autorisées ou atteintes au service peuvent entraîner une suspension ou un bannissement.
					</p>
				),
			},
			{
				title: "Contenu encyclopédique",
				body: (
					<p>
						Les informations et images de cartes peuvent provenir de Wikipédia et Wikimedia Commons selon leurs licences respectives. WikiCard n’est pas affilié à
						Wikimedia Foundation et ne revendique pas la propriété des contenus externes.
					</p>
				),
			},
			{
				title: "Évolution du service",
				body: (
					<p>
						Les règles d’équilibrage, raretés, statistiques et fonctionnalités peuvent évoluer. Les changements importants destinés à un déploiement public devraient
						être accompagnés d’une version et d’une date de mise à jour des présentes conditions.
					</p>
				),
			},
		],
	},
	legal: {
		kicker: "INFORMATIONS ÉDITEUR",
		title: "Mentions légales",
		icon: Scale,
		sections: [
			{
				title: "Éditeur",
				body: (
					<p>
						WikiCard est actuellement présenté comme un projet logiciel. Avant une mise en production publique, cette section doit être complétée avec l’identité ou la
						raison sociale de l’éditeur, son adresse, ses coordonnées de contact et, le cas échéant, les informations d’immatriculation applicables.
					</p>
				),
			},
			{ title: "Hébergement", body: <p>Les coordonnées de l’hébergeur de production doivent être indiquées ici avant ouverture publique du service.</p> },
			{
				title: "Responsable de publication & données",
				body: (
					<p>
						Les coordonnées du responsable de publication et du responsable de traitement des données doivent être renseignées pour la version déployée. Ne publiez pas
						cette page comme mentions légales définitives tant que ces informations n’ont pas été complétées.
					</p>
				),
			},
			{
				title: "Propriété intellectuelle",
				body: (
					<p>
						La marque, l’interface et le code propre à WikiCard relèvent de leurs titulaires respectifs. Les contenus issus de Wikipédia/Wikimedia restent soumis aux
						licences et règles d’attribution de leurs sources.
					</p>
				),
			},
		],
	},
};

export function LegalPage({ kind }: { kind: LegalKind }) {
	const page = content[kind];
	const Icon = page.icon;
	return (
		<div className="legal-shell">
			<header className="legal-topbar">
				<Link to="/" className="legal-back">
					<ArrowLeft size={16} /> Retour à WikiCard
				</Link>
				<span>WIKICARD / LEGAL</span>
			</header>
			<main className="legal-page">
				<div className="legal-title">
					<div>
						<span className="eyebrow">{page.kicker}</span>
						<h1>{page.title}</h1>
						<p>Version du 24 septembre 2026</p>
					</div>
					<Icon size={32} />
				</div>
				<div className="legal-grid">
					{page.sections.map((section, index) => (
						<section key={section.title}>
							<span>{String(index + 1).padStart(2, "0")}</span>
							<div>
								<h2>{section.title}</h2>
								{section.body}
							</div>
						</section>
					))}
				</div>
				<aside className="legal-note">
					Ces pages fournissent une base fonctionnelle au projet WikiCard. Les mentions d’éditeur, d’hébergeur et de contact doivent être complétées avec les informations
					réelles avant une mise en production publique.
				</aside>
			</main>
			<SiteFooter />
		</div>
	);
}
