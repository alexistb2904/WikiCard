import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { ArrowLeft, Cookie, FileText, Scale, ShieldCheck } from "lucide-react";
import { SiteFooter } from "../components/SiteFooter";

export type LegalKind = "privacy" | "data-rights" | "cookies" | "terms" | "community" | "legal";

const DATA_PROTECTION_CONTACT = "wikicard@alexistb.com";

const content: Record<
	LegalKind,
	{
		kicker: string;
		title: string;
		icon: typeof ShieldCheck;
		sections: Array<{ title: string; body: ReactNode }>;
	}
> = {
	privacy: {
		kicker: "DONNÉES PERSONNELLES / RGPD",
		title: "Politique de confidentialité",
		icon: ShieldCheck,
		sections: [
			{
				title: "Champ d’application",
				body: (
					<>
						<p>
							La présente politique décrit les traitements de données à caractère personnel réalisés dans le cadre de WikiCard, jeu de collection en ligne exploité et
							administré depuis la France.
						</p>
						<p>
							Elle s’applique notamment à la création et à l’utilisation d’un compte, à l’authentification, à la progression, aux collections, aux decks, aux combats,
							aux guildes, au marché, aux quêtes, aux notifications et aux opérations de sécurité ou d’administration.
						</p>
						<p>
							WikiCard n’a pas vocation à collecter des catégories particulières de données telles que les données de santé, opinions politiques, convictions
							religieuses, données biométriques d’identification, orientation sexuelle ou autres données sensibles au sens du RGPD.
						</p>
					</>
				),
			},
			{
				title: "Responsable du traitement",
				body: (
					<>
						<p>Le responsable du traitement est l’éditeur de WikiCard, établi en France et exploitant le service à titre non professionnel.</p>
						<p>
							L’éditeur fait usage, pour les mentions publiques du site, de la faculté de préservation de son anonymat prévue par la législation française applicable
							aux éditeurs non professionnels.
						</p>
						<p>
							<strong>Contact relatif aux données personnelles :</strong> {DATA_PROTECTION_CONTACT}.
						</p>
					</>
				),
			},
			{
				title: "Données de compte",
				body: (
					<>
						<p>Lors de la création et de la gestion d’un compte, WikiCard peut traiter les données suivantes :</p>
						<ul>
							<li>adresse e-mail</li>
							<li>pseudo</li>
							<li>avatar lorsqu’un avatar est renseigné</li>
							<li>date de création du compte</li>
							<li>rôle et statut du compte</li>
							<li>mot de passe exclusivement sous forme de hash cryptographique Argon2id</li>
							<li>identifiants techniques liés aux passkeys lorsque cette méthode d’authentification est utilisée.</li>
						</ul>
						<p>Le mot de passe en clair n’est pas conservé par WikiCard.</p>
					</>
				),
			},
			{
				title: "Données de connexion & sécurité",
				body: (
					<>
						<p>Pour assurer l’authentification, protéger les comptes et détecter les usages anormaux, WikiCard traite notamment :</p>
						<ul>
							<li>les sessions ouvertes</li>
							<li>la date de création et de dernière utilisation d’une session</li>
							<li>la date d’expiration ou de révocation d’une session</li>
							<li>
								une empreinte cryptographique de l’adresse IP utilisée lors de la création d’un compte ou d’une session, à des fins de sécurité et de prévention des
								abus
							</li>
							<li>le user-agent du navigateur</li>
							<li>
								lorsque les notifications PWA sont activées, l’identifiant d’abonnement push de l’appareil ainsi que les clés techniques nécessaires au chiffrement
								des notifications.
							</li>
							<li>les identifiants de session et de renouvellement sous forme hashée côté serveur</li>
							<li>
								les données techniques associées aux passkeys, telles que la clé publique, le compteur de sécurité, les transports disponibles et la dernière
								utilisation.
							</li>
						</ul>
						<p>Les secrets de session bruts sont transmis au navigateur au moyen de cookies HttpOnly et ne sont pas stockés en clair dans la base de données.</p>
					</>
				),
			},
			{
				title: "Données liées au jeu",
				body: (
					<>
						<p>L’utilisation de WikiCard entraîne la création de données nécessaires au fonctionnement du jeu, notamment :</p>
						<ul>
							<li>niveau, expérience, victoires et défaites</li>
							<li>packs disponibles et historique d’ouverture</li>
							<li>cartes possédées, favoris et statut des cartes</li>
							<li>decks et cartes composant chaque deck</li>
							<li>progression des quêtes et récompenses obtenues</li>
							<li>crédits virtuels et historique des mouvements du portefeuille</li>
							<li>enchères, offres, achats et ventes</li>
							<li>combats, participants, tours, actions et résultats</li>
							<li>guildes, rôles, invitations, adhésions et progression de guilde</li>
							<li>notifications et événements techniques de jeu</li>
							<li>messages échangés entre amis et messages optionnels joints aux propositions d’échange.</li>
						</ul>
						<p>
							Ces données sont utilisées pour assurer la persistance et l’intégrité de la progression ainsi que pour éviter la duplication de récompenses ou
							d’opérations économiques.
						</p>
					</>
				),
			},
			{
				title: "Données visibles par les autres joueurs",
				body: (
					<>
						<p>Certaines informations sont destinées à être visibles dans les fonctionnalités communautaires du jeu.</p>
						<p>
							Le pseudo, l’avatar éventuel, le rôle, le niveau, l’expérience, les statistiques de combat et certaines informations relatives à la progression peuvent
							notamment apparaître dans les classements, guildes, combats ou profils de jeu.
						</p>
						<p>
							Les fonctionnalités de guilde peuvent également permettre aux membres autorisés de consulter des informations de jeu relatives aux autres membres, comme
							leur progression, leurs cartes ou leurs decks.
						</p>
						<p>
							L’adresse e-mail, le hash du mot de passe, les données de session, l’empreinte d’adresse IP et les secrets d’authentification ne sont pas destinés à
							être rendus publics aux joueurs.
						</p>
					</>
				),
			},
			{
				title: "Finalités des traitements",
				body: (
					<>
						<p>Les données sont utilisées afin de :</p>
						<ul>
							<li>créer, authentifier et sécuriser les comptes</li>
							<li>maintenir les sessions utilisateur</li>
							<li>fournir les fonctionnalités du jeu</li>
							<li>conserver la progression entre plusieurs connexions</li>
							<li>envoyer, uniquement après activation par l’utilisateur, les notifications système liées aux événements WikiCard</li>
							<li>gérer les cartes, decks, guildes, quêtes et combats</li>
							<li>assurer le fonctionnement et la cohérence de l’économie virtuelle</li>
							<li>prévenir la fraude, les abus et les manipulations du jeu</li>
							<li>faire respecter les conditions d’utilisation</li>
							<li>assurer la sécurité et la stabilité du service</li>
							<li>assurer le support et la résolution d’incidents</li>
							<li>mesurer l’audience globale et améliorer l’ergonomie du service au moyen de Rybbit</li>
							<li>journaliser les opérations d’administration présentant un risque pour les utilisateurs ou pour l’intégrité du jeu.</li>
						</ul>
					</>
				),
			},
			{
				title: "Bases légales",
				body: (
					<>
						<p>
							Les traitements nécessaires à la création du compte, à l’authentification, à la sauvegarde de la progression et à l’utilisation des fonctionnalités
							demandées reposent principalement sur l’exécution du service demandé par l’utilisateur.
						</p>
						<p>
							Les traitements nécessaires à la sécurité du service, à la prévention de la fraude, à la journalisation des opérations sensibles, à la protection des
							comptes et à la défense contre les abus reposent sur l’intérêt légitime de WikiCard à maintenir un service fiable et sécurisé.
						</p>
						<p>
							Un traitement peut également être réalisé lorsqu’il est nécessaire au respect d’une obligation légale ou à la constatation, à l’exercice ou à la défense
							de droits en justice.
						</p>
						<p>WikiCard ne fonde actuellement aucun traitement publicitaire ou de prospection commerciale sur le consentement de l’utilisateur.</p>
					</>
				),
			},
			{
				title: "Hébergement & destinataires",
				body: (
					<>
						<p>
							L’infrastructure principale de WikiCard est hébergée en France auprès d’OVHcloud. Les bases de données, services applicatifs et composants techniques
							principaux du service sont administrés depuis la France.
						</p>
						<p>OVH agit comme prestataire d’infrastructure et, pour les données hébergées pour le compte de WikiCard, comme sous-traitant au sens du RGPD.</p>
						<p>
							Les données peuvent également être accessibles aux administrateurs de WikiCard strictement lorsque cet accès est nécessaire à l’administration, à la
							sécurité, au support ou à la résolution d’un incident.
						</p>
						<p>Aucune donnée personnelle des utilisateurs n’est vendue à des régies publicitaires ou à des courtiers en données.</p>
					</>
				),
			},
			{
				title: "Ressources externes",
				body: (
					<>
						<p>
							La version actuelle de l’interface charge certaines ressources directement depuis des services tiers, notamment des polices via Google Fonts, certains
							fichiers audio depuis OpenGameArt et le script de mesure d’audience Rybbit depuis analytics.alexis.qzz.io.
						</p>
						<p>
							Lorsqu’une telle ressource est demandée directement par le navigateur, le fournisseur concerné peut techniquement recevoir l’adresse IP, le user-agent,
							la date de la requête et les informations normalement transmises par une requête HTTP.
						</p>
						<p>Ces ressources ne sont pas utilisées par WikiCard pour réaliser de la publicité ciblée ou établir un profil commercial des utilisateurs.</p>
						<p>
							Lorsque les notifications PWA sont activées, la livraison technique passe également par le service push fourni par le navigateur ou le système de
							l’appareil. Ce prestataire reçoit l’identifiant d’abonnement nécessaire à l’acheminement ; le contenu du message est transmis au moyen du protocole Web
							Push.
						</p>
					</>
				),
			},
			{
				title: "Transferts hors Espace économique européen",
				body: (
					<>
						<p>L’infrastructure principale WikiCard décrite ci-dessus est hébergée en France.</p>
						<p>
							Certaines ressources externes accessibles directement depuis le navigateur peuvent cependant être fournies par des opérateurs disposant d’une
							infrastructure internationale. Des données techniques de connexion peuvent alors être traitées en dehors de l’infrastructure OVH de WikiCard.
						</p>
						<p>WikiCard privilégie, lorsque cela est raisonnablement possible, l’hébergement local des ressources afin de réduire ces échanges avec des tiers.</p>
					</>
				),
			},
			{
				title: "Durées de conservation",
				body: (
					<>
						<p>
							Les données directement nécessaires au fonctionnement du compte et à la progression sont conservées pendant la durée d’existence du compte, sous réserve
							des données devant être conservées plus longtemps pour assurer l’intégrité d’un historique ou répondre à une obligation légale.
						</p>
						<p>Par défaut, une session WikiCard et les cookies d’authentification nécessaires associés expirent au plus tard dix heures après la connexion.</p>
						<p>
							Lorsque « Rester connecté » est activé, la session peut être maintenue jusqu’à trente jours sur l’appareil concerné. Une session peut être révoquée plus
							tôt en cas de déconnexion, de changement de mot de passe, de suppression ou suspension du compte, ou pour des raisons de sécurité.
						</p>
						<p>Les demandes de réinitialisation de mot de passe expirent après trente minutes.</p>
						<p>
							Un abonnement aux notifications PWA est conservé tant qu’il reste actif sur l’appareil concerné. Il est supprimé lors d’une désactivation explicite,
							d’une déconnexion sur cet appareil, de la suppression du compte ou automatiquement lorsque le fournisseur push signale que l’abonnement a expiré.
						</p>
						<p>
							Les messages de la messagerie entre amis sont éphémères : ils deviennent inaccessibles au bout de sept jours et sont supprimés automatiquement. La
							suppression d’une relation d’amitié entraîne également la suppression de la conversation correspondante. Les messages optionnels joints à une
							proposition ou à une réponse d’échange font partie du reçu d’échange et peuvent être conservés avec cet historique.
						</p>
						<p>
							Lorsqu’un message est signalé depuis la messagerie, une copie du message concerné et du contexte précédent de cette conversation sur une durée maximale
							de vingt-quatre heures peut être conservée dans le dossier de modération afin de permettre son examen, y compris si les messages ordinaires expirent
							ensuite.
						</p>
						<p>
							Les données de jeu historiques peuvent rester associées à un identifiant technique après anonymisation lorsqu’elles sont nécessaires à la cohérence des
							enchères, combats, cartes, portefeuilles ou journaux d’audit.
						</p>
						<p>
							Les durées de conservation font l’objet d’une réévaluation périodique et ne doivent pas permettre la conservation indéfinie de données personnelles
							devenues inutiles.
						</p>
					</>
				),
			},
			{
				title: "Suppression du compte",
				body: (
					<>
						<p>L’utilisateur peut demander la suppression de son compte depuis son profil.</p>
						<p>La suppression entraîne notamment :</p>
						<ul>
							<li>le passage du compte à l’état supprimé</li>
							<li>le remplacement de l’adresse e-mail et du pseudo par des valeurs techniques anonymisées</li>
							<li>la suppression de l’avatar</li>
							<li>la neutralisation du mot de passe</li>
							<li>la suppression des sessions</li>
							<li>la suppression des jetons de réinitialisation</li>
							<li>la suppression des notifications personnelles</li>
							<li>la suppression des abonnements aux notifications push associés au compte</li>
							<li>la désactivation des guildes possédées par le compte</li>
							<li>la rédaction de certaines traces d’administration contenant antérieurement des informations d’identité.</li>
						</ul>
						<p>
							Certains historiques purement fonctionnels peuvent rester rattachés à l’identifiant technique anonymisé lorsque leur suppression compromettrait
							l’intégrité du jeu ou les historiques d’autres utilisateurs.
						</p>
					</>
				),
			},
			{
				title: "Mineurs & âge minimum",
				body: (
					<>
						<p>
							WikiCard est réservé aux personnes âgées d’au moins 18 ans. Cette condition est présentée lors de l’inscription en raison de la variété des contenus
							encyclopédiques susceptibles d’apparaître sur les cartes.
						</p>
						<p>
							Si WikiCard apprend qu’un compte a été créé par une personne ne remplissant pas cette condition, le compte peut être suspendu ou supprimé et les données
							associées traitées conformément aux obligations légales applicables.
						</p>
					</>
				),
			},
			{
				title: "Connexion avec Google ou Discord",
				body: (
					<>
						<p>
							WikiCard peut proposer, lorsqu’ils sont configurés par l’éditeur, des boutons de connexion ou de création de compte via Google et Discord. Ces options
							sont désactivées lorsqu’aucun identifiant OAuth n’est configuré sur le serveur.
						</p>
						<p>
							Lorsque vous choisissez l’un de ces services, vous êtes redirigé vers le fournisseur concerné. WikiCard reçoit ensuite les informations strictement
							nécessaires à l’authentification et à la création ou liaison du compte : identifiant du compte chez le fournisseur, adresse e-mail vérifiée, nom ou
							pseudonyme public et, lorsqu’il est disponible, avatar.
						</p>
						<p>
							WikiCard ne conserve pas les mots de passe Google ou Discord et ne stocke pas les jetons d’accès OAuth après la récupération du profil nécessaire à la
							connexion. Le lien entre le compte WikiCard et le fournisseur est conservé jusqu’à la suppression du compte ou à une éventuelle fonction future de
							dissociation.
						</p>
					</>
				),
			},
			{
				title: "Protection anti-bot & captcha",
				body: (
					<>
						<p>
							Les formulaires d’authentification par mot de passe utilisent un captcha SVG généré directement par l’infrastructure WikiCard. Aucun service de captcha
							publicitaire ou tiers n’est sollicité.
						</p>
						<p>
							Le serveur conserve temporairement dans Redis un identifiant de défi, une empreinte cryptographique de la réponse attendue, le contexte du formulaire et
							l’heure de génération. Le défi est à usage unique et expire après quelques minutes.
						</p>
						<p>
							Ce traitement, associé aux limitations de débit et à un champ anti-spam invisible, répond à l’intérêt légitime de protéger les comptes et
							l’infrastructure contre l’automatisation abusive, le credential stuffing et la création automatisée de comptes.
						</p>
					</>
				),
			},
			{
				title: "Sécurité",
				body: (
					<>
						<p>WikiCard applique notamment les mesures suivantes :</p>
						<ul>
							<li>hashage Argon2id des mots de passe</li>
							<li>jetons de session opaques et aléatoires</li>
							<li>stockage serveur uniquement du hash des jetons</li>
							<li>cookies d’authentification HttpOnly</li>
							<li>attribut Secure en environnement de production</li>
							<li>SameSite=Lax</li>
							<li>rotation des jetons de renouvellement</li>
							<li>révocation de sessions lors de certaines opérations sensibles</li>
							<li>limitation de débit sur les opérations d’authentification</li>
							<li>prise en charge des passkeys WebAuthn</li>
							<li>journalisation des opérations administratives sensibles</li>
							<li>séparation logique entre l’interface web, l’API, PostgreSQL et Redis.</li>
						</ul>
						<p>
							Aucune mesure de sécurité ne pouvant éliminer totalement le risque, WikiCard adapte ces mesures en fonction de l’évolution du service et des risques
							identifiés.
						</p>
					</>
				),
			},
			{
				title: "Violation de données",
				body: (
					<>
						<p>
							En cas de violation de données personnelles susceptible d’engendrer un risque pour les droits et libertés des personnes, WikiCard documentera l’incident
							et procédera, lorsque les conditions légales sont réunies, aux notifications requises auprès de la CNIL.
						</p>
						<p>
							Lorsqu’une violation est susceptible d’engendrer un risque élevé pour les personnes concernées, celles-ci seront également informées conformément aux
							exigences du RGPD.
						</p>
					</>
				),
			},
			{
				title: "Décisions automatisées",
				body: (
					<>
						<p>
							WikiCard utilise des traitements automatisés pour faire fonctionner les mécanismes du jeu : attribution de cartes, calcul des statistiques, raretés,
							progression, récompenses, classements et résolution des combats.
						</p>
						<p>
							Ces traitements concernent uniquement le fonctionnement ludique de WikiCard et ne constituent pas une décision produisant des effets juridiques ou
							affectant de manière similaire et significative la situation d’un utilisateur au sens du RGPD.
						</p>
					</>
				),
			},
			{
				title: "Modification de cette politique",
				body: (
					<p>
						La présente politique peut être modifiée lorsque le fonctionnement de WikiCard, ses prestataires, ses traitements ou la réglementation évoluent. La date
						figurant en haut de cette page correspond à la version applicable. Toute modification substantielle devra être portée à la connaissance des utilisateurs de
						manière appropriée.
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
				title: "Droit d’accès",
				body: (
					<>
						<p>
							Vous pouvez demander confirmation que des données personnelles vous concernant sont traitées par WikiCard et, lorsqu’elles le sont, obtenir une copie de
							ces données ainsi que les informations prévues par la réglementation.
						</p>
						<p>
							Cela peut inclure, selon la demande, les informations de compte, les données de progression, les sessions, les données de jeu et les opérations
							directement rattachables à votre compte.
						</p>
					</>
				),
			},
			{
				title: "Droit de rectification",
				body: (
					<>
						<p>Vous pouvez demander la correction de données personnelles inexactes ou incomplètes.</p>
						<p>Certaines informations, comme le pseudo, peuvent être modifiées directement depuis les fonctions prévues par WikiCard.</p>
						<p>
							Les résultats d’une partie, d’un pack, d’une enchère ou d’une transaction ne sont pas librement modifiables lorsqu’une telle modification compromettrait
							l’intégrité du jeu. Une éventuelle correction opérateur doit rester justifiée et auditée.
						</p>
					</>
				),
			},
			{
				title: "Droit à l’effacement",
				body: (
					<>
						<p>Vous pouvez demander l’effacement de vos données lorsque les conditions prévues par le RGPD sont réunies.</p>
						<p>
							WikiCard propose également une fonction de suppression de compte. Elle supprime ou anonymise les principaux identifiants directs et révoque les accès.
						</p>
						<p>
							L’effacement n’est toutefois pas absolu. Certaines données peuvent être conservées lorsqu’une obligation légale l’impose ou lorsqu’un historique
							technique ou transactionnel est nécessaire à la constatation, l’exercice ou la défense de droits, à la sécurité ou à l’intégrité du service.
						</p>
					</>
				),
			},
			{
				title: "Droit à la limitation",
				body: (
					<p>
						Dans les situations prévues par le RGPD, vous pouvez demander que le traitement de certaines données soit temporairement limité, par exemple pendant la
						vérification de leur exactitude ou de la légitimité d’un traitement contesté.
					</p>
				),
			},
			{
				title: "Droit d’opposition",
				body: (
					<>
						<p>
							Vous pouvez vous opposer, pour des raisons tenant à votre situation particulière, aux traitements fondés sur l’intérêt légitime, notamment lorsque les
							conditions prévues par l’article 21 du RGPD sont réunies.
						</p>
						<p>
							Le droit d’opposition ne permet pas d’empêcher les traitements strictement indispensables à l’exécution du service demandé ou au respect d’une
							obligation légale.
						</p>
					</>
				),
			},
			{
				title: "Droit à la portabilité",
				body: (
					<p>
						Lorsque les conditions légales sont réunies, vous pouvez obtenir dans un format structuré, couramment utilisé et lisible par machine les données
						personnelles que vous avez fournies et dont le traitement repose sur un contrat ou sur votre consentement et est effectué à l’aide de procédés automatisés.
					</p>
				),
			},
			{
				title: "Retrait du consentement",
				body: (
					<p>
						Lorsqu’un traitement futur serait fondé sur votre consentement, vous pourriez retirer celui-ci à tout moment sans remettre en cause la licéité des
						traitements réalisés avant ce retrait. La version actuelle de WikiCard ne repose pas sur le consentement pour de la publicité ou de la prospection
						commerciale.
					</p>
				),
			},
			{
				title: "Délai de réponse",
				body: (
					<>
						<p>
							Une demande relative à l’exercice de vos droits est traitée dans les délais prévus par le RGPD, en principe dans un délai d’un mois à compter de sa
							réception.
						</p>
						<p>
							Ce délai peut être prolongé lorsque la réglementation le permet, notamment en raison de la complexité ou du nombre de demandes. L’utilisateur est alors
							informé de cette prolongation et de ses motifs.
						</p>
					</>
				),
			},
			{
				title: "Vérification de l’identité",
				body: (
					<p>
						Afin d’éviter qu’une personne obtienne ou supprime les données d’un autre utilisateur, WikiCard peut demander les informations strictement nécessaires pour
						vérifier l’identité du demandeur lorsqu’un doute raisonnable existe. Aucun justificatif disproportionné ne doit être demandé.
					</p>
				),
			},
			{
				title: "Exercer vos droits",
				body: (
					<>
						<p>Les demandes peuvent être adressées au canal dédié à la protection des données :</p>
						<p>
							<strong>{DATA_PROTECTION_CONTACT}</strong>
						</p>
						<p>La demande doit permettre d’identifier le compte concerné et le droit que vous souhaitez exercer.</p>
					</>
				),
			},
			{
				title: "Réclamation auprès de la CNIL",
				body: (
					<p>
						Si vous estimez, après avoir contacté WikiCard, que vos droits relatifs à vos données ne sont pas respectés, vous pouvez introduire une réclamation auprès
						de la Commission nationale de l’informatique et des libertés (CNIL), autorité française de contrôle compétente.
					</p>
				),
			},
		],
	},

	cookies: {
		kicker: "COOKIES / STOCKAGE LOCAL",
		title: "Cookies & stockage",
		icon: Cookie,
		sections: [
			{
				title: "Absence de cookies publicitaires",
				body: (
					<>
						<p>
							La version actuelle de WikiCard n’intègre aucun cookie publicitaire, pixel marketing, identifiant de ciblage ou outil de suivi comportemental destiné à
							la publicité.
						</p>
						<p>
							WikiCard utilise Rybbit pour mesurer l’audience et comprendre l’utilisation générale du site. Le script de mesure est servi depuis
							<strong> analytics.alexis.qzz.io</strong> et n’est pas utilisé par WikiCard à des fins de ciblage publicitaire.
						</p>
					</>
				),
			},
			{
				title: "Cookie wikicard_session",
				body: (
					<>
						<p>
							<strong>Nom :</strong> wikicard_session
						</p>
						<p>
							<strong>Finalité :</strong> authentifier l’utilisateur auprès de l’API WikiCard et protéger l’accès aux fonctionnalités nécessitant un compte.
						</p>
						<p>
							<strong>Type :</strong> cookie strictement nécessaire.
						</p>
						<p>
							<strong>Protection :</strong> HttpOnly, SameSite=Lax, Secure en production.
						</p>
						<p>
							<strong>Durée :</strong> jusqu’à dix heures par défaut, ou jusqu’à trente jours lorsque « Rester connecté » est activé. L’expiration est enregistrée
							explicitement dans le cookie afin que la session ne dépende pas uniquement de la durée de vie du processus du navigateur.
						</p>
					</>
				),
			},
			{
				title: "Cookie wikicard_refresh",
				body: (
					<>
						<p>
							<strong>Nom :</strong> wikicard_refresh
						</p>
						<p>
							<strong>Finalité :</strong> renouveler de manière sécurisée une session expirée sans demander à nouveau le mot de passe à chaque renouvellement.
						</p>
						<p>
							<strong>Type :</strong> cookie strictement nécessaire.
						</p>
						<p>
							<strong>Protection :</strong> HttpOnly, SameSite=Lax, Secure en production et rotation lors du renouvellement.
						</p>
						<p>
							<strong>Durée sans « Rester connecté » :</strong> jusqu’à dix heures à compter de la connexion. Le cookie possède une expiration explicite afin de
							conserver la session lors d’un rechargement ou d’un redémarrage normal du navigateur pendant cette période.
						</p>
						<p>
							<strong>Durée avec « Rester connecté » :</strong> jusqu’à trente jours.
						</p>
					</>
				),
			},
			{
				title: "Cookies nécessaires & mesure d’audience",
				body: (
					<>
						<p>
							Les cookies d’authentification WikiCard ont pour finalité de permettre la connexion, le maintien sécurisé de la session et l’accès au service demandé
							par l’utilisateur.
						</p>
						<p>
							La mesure d’audience Rybbit est distincte de ces cookies d’authentification. WikiCard doit conserver une configuration respectueuse de la vie privée et,
							si un futur paramétrage introduit un traceur ou identifiant non exempté de consentement, son activation devra être conditionnée au recueil préalable du
							consentement requis.
						</p>
					</>
				),
			},
			{
				title: "Captcha local anti-bot",
				body: (
					<>
						<p>
							Les formulaires de connexion et d’inscription par mot de passe utilisent une vérification visuelle générée directement par l’API WikiCard au moyen d’une
							bibliothèque locale. Aucun appel à Google reCAPTCHA, hCaptcha, Turnstile ou autre fournisseur de captcha tiers n’est effectué.
						</p>
						<p>
							Le défi est conservé temporairement côté serveur dans Redis, à usage unique, puis supprimé lors de sa vérification ou automatiquement après expiration.
							Ce mécanisme ne nécessite pas de cookie publicitaire ni d’identifiant de suivi intersite.
						</p>
					</>
				),
			},
			{
				title: "Préférences audio locales",
				body: (
					<>
						<p>
							WikiCard conserve localement dans le navigateur une entrée nommée
							<strong> wikicard-audio</strong>.
						</p>
						<p>
							Cette donnée contient uniquement les préférences liées au son : volume général, volume des effets, activation ou désactivation du son et réglages
							associés.
						</p>
						<p>
							Elle ne contient ni adresse e-mail, ni mot de passe, ni jeton d’authentification et n’est pas utilisée pour suivre l’utilisateur entre plusieurs sites.
						</p>
					</>
				),
			},
			{
				title: "Ressources tierces sans finalité publicitaire",
				body: (
					<>
						<p>L’utilisation d’une ressource distante n’implique pas nécessairement le dépôt d’un cookie.</p>
						<p>
							La version actuelle de WikiCard charge toutefois certaines polices depuis Google Fonts et certains fichiers audio depuis OpenGameArt. Ces services
							reçoivent nécessairement les informations techniques permettant de répondre à la requête, notamment l’adresse IP du terminal.
						</p>
						<p>Ces requêtes ne sont pas utilisées par WikiCard comme mécanisme de publicité ou de ciblage.</p>
					</>
				),
			},
			{
				title: "Évolution future",
				body: (
					<p>
						Si WikiCard ajoute ultérieurement un outil publicitaire, social ou un mécanisme de suivi plus intrusif, la présente politique devra être mise à jour et le
						traceur concerné ne devra être activé qu’après recueil d’un consentement valable lorsque celui-ci est requis.
					</p>
				),
			},
		],
	},

	terms: {
		kicker: "CONDITIONS D’UTILISATION",
		title: "Conditions générales d’utilisation",
		icon: FileText,
		sections: [
			{
				title: "Acceptation & documents contractuels",
				body: (
					<>
						<p>
							Les présentes conditions encadrent l’accès et l’utilisation de WikiCard, jeu en ligne permettant notamment d’ouvrir des packs, collectionner des cartes
							inspirées de contenus encyclopédiques, constituer des decks, participer à des combats, rejoindre des guildes et utiliser un marché virtuel.
						</p>
						<p>
							La création d’un compte ou l’utilisation du service implique l’acceptation des présentes conditions, des{" "}
							<Link to="/community-rules">règles de la communauté</Link> et la prise de connaissance de la <Link to="/privacy">politique de confidentialité</Link>.
						</p>
					</>
				),
			},
			{
				title: "Éligibilité, âge & compte personnel",
				body: (
					<>
						<p>
							WikiCard est réservé aux personnes âgées d’au moins 18 ans. Les cartes étant issues de sujets encyclopédiques très variés, certaines peuvent aborder des
							thèmes historiques, politiques, médicaux, violents ou autrement sensibles.
						</p>
						<p>
							Un compte est personnel. Sauf autorisation expresse du service, une personne ne doit pas utiliser plusieurs comptes pour contourner des limites,
							accumuler des récompenses, manipuler le marché, les combats ou les classements, ou éviter une sanction.
						</p>
						<p>
							L’utilisateur doit fournir des informations exactes, conserver ses moyens d’authentification confidentiels et signaler rapidement toute utilisation non
							autorisée de son compte.
						</p>
					</>
				),
			},
			{
				title: "Méthodes de connexion externes",
				body: (
					<>
						<p>
							WikiCard peut permettre l’inscription ou la connexion via Google ou Discord lorsque ces intégrations sont configurées. L’utilisateur reste également
							soumis aux conditions du fournisseur qu’il choisit d’utiliser.
						</p>
						<p>
							Une adresse e-mail vérifiée peut être utilisée pour rattacher de manière sécurisée une connexion externe à un compte WikiCard existant portant la même
							adresse. Un compte créé via un fournisseur externe reste un compte WikiCard soumis aux présentes conditions et aux règles de la communauté.
						</p>
					</>
				),
			},
			{
				title: "Sécurité du compte & authentification",
				body: (
					<>
						<p>
							Les mots de passe, passkeys, sessions et autres moyens d’authentification ne doivent pas être cédés, partagés ou utilisés pour donner accès au compte à
							un tiers.
						</p>
						<p>
							Pour protéger le service, WikiCard peut appliquer des limitations de débit, captchas locaux, révocations de sessions, contrôles anti-abus et autres
							mesures proportionnées. Certaines opérations peuvent être temporairement refusées lorsqu’un comportement automatisé ou anormal est détecté.
						</p>
						<p>
							Une connexion standard peut rester active jusqu’à dix heures. L’option « Rester connecté » peut prolonger cette durée jusqu’à trente jours sur
							l’appareil concerné. Un redéploiement technique du service n’a pas vocation à invalider une session encore valable, sous réserve des mesures de sécurité
							ou de révocation mentionnées ci-dessus.
						</p>
					</>
				),
			},
			{
				title: "Utilisation acceptable",
				body: (
					<>
						<p>L’utilisateur s’engage à respecter les lois applicables ainsi que les règles de la communauté. Sont notamment interdits :</p>
						<ul>
							<li>l’accès ou la tentative d’accès à un compte, une donnée ou une zone du service sans autorisation</li>
							<li>le contournement des limitations techniques ou de sécurité</li>
							<li>le spam, le phishing, les liens malveillants et les tentatives d’escroquerie</li>
							<li>le harcèlement, les menaces, l’usurpation d’identité ou la publication d’informations personnelles d’un tiers sans autorisation</li>
							<li>les comportements visant à perturber, surcharger ou dégrader le service.</li>
						</ul>
					</>
				),
			},
			{
				title: "Bots, automatisation & exploitation de failles",
				body: (
					<>
						<p>
							L’utilisation de bots, scripts, macros, navigateurs automatisés ou autres outils destinés à jouer, ouvrir des packs, enchérir, commercer, combattre ou
							agir à la place d’un utilisateur est interdite lorsqu’elle procure un avantage, contourne une limite ou perturbe le fonctionnement normal du service.
						</p>
						<p>
							Il est également interdit d’exploiter volontairement un bug, une erreur de calcul, une faiblesse de sécurité ou un comportement non prévu pour obtenir
							des cartes, crédits, récompenses, classements ou tout autre avantage. Les vulnérabilités doivent être signalées plutôt qu’exploitées.
						</p>
					</>
				),
			},
			{
				title: "Marché, combats & jeu équitable",
				body: (
					<>
						<p>
							Les utilisateurs doivent agir de bonne foi dans le marché, les guildes, les combats et les classements. Sont notamment interdits la collusion, le
							"boosting", les enchères artificielles entre comptes liés, les transferts organisés pour contourner les règles, les faux échanges et toute manipulation
							destinée à fausser un prix, un classement, une récompense ou un résultat.
						</p>
						<p>
							WikiCard peut annuler ou corriger une opération manifestement frauduleuse, dupliquée ou issue d’une anomalie technique lorsque cela est nécessaire pour
							rétablir l’intégrité du jeu.
						</p>
					</>
				),
			},
			{
				title: "Économie & objets virtuels",
				body: (
					<>
						<p>
							Les crédits, cartes, packs, récompenses, statistiques et autres éléments présents dans WikiCard sont des éléments virtuels internes au jeu. Ils ne
							constituent ni une monnaie électronique, ni un instrument financier, ni une promesse de valeur.
						</p>
						<p>
							Ils ne sont pas convertibles ou remboursables en argent réel via WikiCard et ne doivent pas être vendus contre de l’argent réel en dehors d’un canal
							officiel qui serait expressément prévu à cet effet.
						</p>
						<p>
							La version actuelle du service ne propose pas d’achat d’objets virtuels contre de l’argent réel. Si cette situation évolue, les conditions et
							informations requises seront mises à jour avant la mise en service concernée.
						</p>
					</>
				),
			},
			{
				title: "Contenus encyclopédiques & licences",
				body: (
					<>
						<p>
							Les textes, informations, métadonnées et images associés aux cartes peuvent provenir notamment de Wikipédia, Wikidata et Wikimedia Commons et restent
							soumis à leurs licences, crédits, conditions d’attribution et éventuelles restrictions propres.
						</p>
						<p>
							La présence d’un sujet, d’un personnage, d’un symbole ou d’un événement sensible dans une carte a une finalité encyclopédique et ne signifie pas que
							WikiCard approuve, soutient ou promeut ce sujet.
						</p>
						<p>WikiCard n’est ni édité, ni approuvé, ni sponsorisé par la Wikimedia Foundation.</p>
					</>
				),
			},
			{
				title: "Contenus fournis par les utilisateurs",
				body: (
					<>
						<p>
							L’utilisateur reste responsable des éléments qu’il choisit de publier dans le service, notamment son pseudo, son avatar, le nom et la description d’une
							guilde ou tout autre contenu social qui pourrait être ajouté.
						</p>
						<p>
							Il accorde à WikiCard une autorisation non exclusive, mondiale et limitée à la durée nécessaire au fonctionnement du service pour héberger, reproduire
							et afficher ces éléments dans les fonctionnalités où ils ont été fournis. Cette autorisation n’emporte aucun transfert de propriété.
						</p>
					</>
				),
			},
			{
				title: "Modération, suspension & bannissement",
				body: (
					<>
						<p>
							En cas de violation des présentes conditions ou des règles de la communauté, de fraude, d’abus, de risque de sécurité ou d’atteinte aux autres joueurs,
							WikiCard peut, selon la gravité, avertir, restreindre une fonctionnalité, révoquer des sessions, suspendre ou supprimer un compte, retirer un contenu ou
							annuler des gains obtenus en violation des règles.
						</p>
						<p>
							Une mesure peut être temporaire ou définitive. Lorsque les circonstances le permettent, elle est prise de manière proportionnée au comportement
							constaté, à sa répétition et à son impact sur le service ou les autres utilisateurs.
						</p>
					</>
				),
			},
			{
				title: "Résiliation & suppression du compte",
				body: (
					<>
						<p>
							L’utilisateur peut cesser d’utiliser WikiCard à tout moment et demander la suppression de son compte depuis les fonctions prévues dans son profil ou via
							le canal de contact indiqué dans les documents légaux.
						</p>
						<p>
							La suppression entraîne la perte définitive de l’accès au compte et à la progression correspondante. Certaines données peuvent rester conservées ou
							anonymisées lorsqu’elles sont nécessaires à la sécurité, à l’intégrité des historiques partagés, à la constatation de droits ou au respect d’une
							obligation légale.
						</p>
					</>
				),
			},
			{
				title: "Disponibilité & évolution du service",
				body: (
					<>
						<p>
							WikiCard est fourni selon disponibilité. Des interruptions peuvent survenir pour maintenance, sécurité, migration, incident technique ou dépendance à un
							service tiers.
						</p>
						<p>
							Les règles de jeu, probabilités, raretés, statistiques, récompenses, limites de packs, mécaniques de combat, fonctions sociales et équilibres
							économiques peuvent évoluer afin de maintenir l’intérêt, la sécurité et l’intégrité du jeu.
						</p>
					</>
				),
			},
			{
				title: "Absence de garantie & responsabilité",
				body: (
					<>
						<p>
							Dans les limites autorisées par la loi, WikiCard est fourni « en l’état » et sans garantie de disponibilité permanente, d’absence totale d’erreurs ou de
							compatibilité avec tout équipement.
						</p>
						<p>
							L’éditeur ne saurait être tenu responsable d’un dommage indirect résultant notamment d’une interruption, d’un service tiers, d’un usage contraire aux
							présentes conditions ou d’un événement échappant raisonnablement à son contrôle. Aucune disposition ne limite une responsabilité qui ne pourrait
							légalement être exclue ou limitée.
						</p>
					</>
				),
			},
			{
				title: "Modification des conditions",
				body: (
					<p>
						Les présentes conditions peuvent être mises à jour pour tenir compte des évolutions du service, de la sécurité ou de la réglementation. En cas de
						modification substantielle, une information appropriée sera fournie. La date de version affichée sur cette page permet d’identifier les conditions
						applicables.
					</p>
				),
			},
			{
				title: "Droit applicable & contact",
				body: (
					<>
						<p>
							Le service est exploité depuis la France. Sous réserve des dispositions impératives applicables à l’utilisateur, les présentes conditions sont soumises
							au droit français.
						</p>
						<p>
							Pour une question relative aux présentes conditions, à la sécurité, à une sanction ou à un contenu, vous pouvez contacter
							<strong> {DATA_PROTECTION_CONTACT}</strong>. Les utilisateurs conservent les recours et droits dont ils bénéficient en vertu des règles impératives
							applicables.
						</p>
					</>
				),
			},
		],
	},

	community: {
		kicker: "COMMUNAUTÉ / FAIR PLAY",
		title: "Règles de la communauté",
		icon: ShieldCheck,
		sections: [
			{
				title: "Respect des autres",
				body: (
					<>
						<p>
							WikiCard doit rester un espace ludique, sûr et équitable. Les insultes ciblées, menaces, propos dégradants, appels à la haine, à la violence ou à la
							discrimination fondés notamment sur l’origine, la nationalité, la religion, le genre, l’orientation sexuelle, le handicap ou toute autre caractéristique
							protégée sont interdits.
						</p>
						<p>
							Des sujets, symboles ou personnages historiques sensibles peuvent apparaître dans les cartes pour des raisons encyclopédiques ; leur présence ne permet
							pas d’utiliser le service pour harceler une personne ou promouvoir une idéologie violente ou haineuse.
						</p>
					</>
				),
			},
			{
				title: "Harcèlement, intimidation & données personnelles",
				body: (
					<ul>
						<li>pas de menaces, intimidation ou campagne de harcèlement</li>
						<li>pas de messages répétés non désirés ou de ciblage coordonné</li>
						<li>pas de divulgation d’informations personnelles concernant un tiers sans son accord</li>
						<li>pas de pression ou de chantage lié à une guilde, un duel, une enchère ou un échange.</li>
					</ul>
				),
			},
			{
				title: "Bots, triche & exploitation",
				body: (
					<>
						<p>
							Les bots, scripts, macros ou outils automatisés destinés à jouer ou agir à votre place sont interdits lorsqu’ils procurent un avantage, contournent les
							limites ou dégradent le service.
						</p>
						<p>
							Ne profitez pas d’un bug ou d’une faille pour obtenir des cartes, crédits, récompenses, victoires ou informations auxquelles vous ne devriez pas avoir
							accès. Signalez le problème.
						</p>
					</>
				),
			},
			{
				title: "Un compte par personne",
				body: (
					<>
						<p>
							La création de plusieurs comptes pour accumuler des récompenses, se transférer des objets, manipuler des enchères ou classements, contourner une
							sanction ou fausser des combats est interdite.
						</p>
						<p>Il est également interdit de vendre, acheter ou louer un compte WikiCard.</p>
					</>
				),
			},
			{
				title: "Pseudos, avatars & guildes",
				body: (
					<ul>
						<li>pas d’usurpation d’identité d’un autre joueur, d’un membre de l’équipe ou d’une organisation</li>
						<li>pas de pseudo, avatar, nom ou description de guilde haineux, menaçant, frauduleux ou manifestement trompeur</li>
						<li>pas d’utilisation d’un espace de profil ou de guilde comme support de spam, phishing ou publicité non sollicitée.</li>
					</ul>
				),
			},
			{
				title: "Marché & échanges honnêtes",
				body: (
					<>
						<p>
							Les arnaques, faux accords, enchères artificielles, collusions entre comptes, manipulations de prix et opérations organisées pour contourner les limites
							de jeu sont interdites.
						</p>
						<p>
							Les cartes et crédits virtuels ne doivent pas être vendus contre de l’argent réel en dehors d’un mécanisme officiel qui serait expressément proposé par
							WikiCard.
						</p>
					</>
				),
			},
			{
				title: "Combats, classements & récompenses",
				body: (
					<p>
						Le boosting, les défaites organisées, la collusion, le partage de comptes et toute pratique destinée à fausser un classement, une quête, une récompense ou
						un résultat de combat sont interdits.
					</p>
				),
			},
			{
				title: "Spam, publicité & escroquerie",
				body: (
					<ul>
						<li>pas de spam, chaînes de messages ou publicité répétitive non sollicitée</li>
						<li>pas de liens malveillants, phishing ou tentative d’obtenir un mot de passe, une passkey ou une information confidentielle</li>
						<li>pas de fraude se faisant passer pour un support, un administrateur ou une récompense officielle.</li>
					</ul>
				),
			},
			{
				title: "Sécurité de la plateforme",
				body: (
					<p>
						N’essayez pas d’accéder sans autorisation aux données, comptes, outils d’administration ou infrastructures de WikiCard, et ne tentez pas de contourner les
						limites de débit, captchas, contrôles d’accès ou autres mesures de sécurité.
					</p>
				),
			},
			{
				title: "Signalement & application des règles",
				body: (
					<>
						<p>
							Les comportements contraires à ces règles peuvent être signalés via les moyens disponibles dans le service ou à
							<strong> {DATA_PROTECTION_CONTACT}</strong>. Ne lancez pas de campagne publique contre un utilisateur : fournissez les informations utiles au
							signalement.
						</p>
						<p>
							En fonction de la gravité et de la répétition, WikiCard peut appliquer un avertissement, une restriction, une révocation de session, une suspension ou
							un bannissement définitif, retirer un contenu ou annuler les gains obtenus en violation des règles.
						</p>
					</>
				),
			},
		],
	},

	legal: {
		kicker: "INFORMATIONS ÉDITEUR / LCEN",
		title: "Mentions légales",
		icon: Scale,
		sections: [
			{
				title: "Édition du service",
				body: (
					<>
						<p>WikiCard est un service de communication au public en ligne édité depuis la France à titre non professionnel.</p>
						<p>
							Conformément aux dispositions applicables aux éditeurs non professionnels de services de communication au public en ligne, l’éditeur choisit de
							préserver son anonymat.
						</p>
						<p>
							Les informations permettant son identification ont été communiquées à son fournisseur de services d’hébergement conformément aux obligations légales
							applicables.
						</p>
					</>
				),
			},
			{
				title: "Hébergeur",
				body: (
					<>
						<p>
							<strong>OVH SAS</strong>
							<br />
							SAS au capital de 50 000 000 €
							<br />
							RCS Lille Métropole 424 761 419
							<br />
							2 rue Kellermann
							<br />
							59100 Roubaix
							<br />
							France
						</p>
						<p>L’infrastructure de production utilisée par WikiCard est hébergée en France.</p>
					</>
				),
			},
			{
				title: "Responsable de publication",
				body: (
					<>
						<p>Le responsable de publication est l’éditeur non professionnel de WikiCard.</p>
						<p>
							Lorsque l’éditeur non professionnel fait usage de son droit à l’anonymat, les demandes nécessitant légalement l’identification de l’éditeur peuvent être
							transmises selon les procédures prévues par la législation applicable et, le cas échéant, par l’intermédiaire de l’hébergeur.
						</p>
					</>
				),
			},
			{
				title: "Données personnelles",
				body: (
					<>
						<p>
							Les traitements de données personnelles réalisés dans le cadre de WikiCard sont décrits dans la politique de confidentialité et dans la page consacrée
							aux droits des utilisateurs.
						</p>
						<p>
							<strong>Contact données personnelles :</strong> {DATA_PROTECTION_CONTACT}.
						</p>
					</>
				),
			},
			{
				title: "Propriété intellectuelle WikiCard",
				body: (
					<p>
						Sauf mention contraire, le code, les éléments graphiques originaux, la structure de l’application, l’identité visuelle WikiCard, les éléments de gameplay et
						les contenus créés spécifiquement pour le service restent soumis aux droits de leurs titulaires respectifs.
					</p>
				),
			},
			{
				title: "Wikipédia & Wikimedia",
				body: (
					<>
						<p>WikiCard utilise des données et contenus issus de projets Wikimedia afin de construire certaines cartes et informations encyclopédiques.</p>
						<p>
							Les textes, images et autres contenus provenant de Wikipédia, Wikidata ou Wikimedia Commons restent soumis aux licences et conditions applicables à
							leurs sources respectives.
						</p>
						<p>WikiCard n’est pas affilié à la Wikimedia Foundation et l’utilisation du nom Wikipédia ne doit pas être interprétée comme une approbation du service.</p>
					</>
				),
			},
			{
				title: "Liens & services tiers",
				body: (
					<p>
						WikiCard peut contenir des liens ou charger des ressources provenant de services tiers. L’éditeur n’exerce pas de contrôle sur les contenus, politiques de
						confidentialité ou conditions d’utilisation de ces services externes.
					</p>
				),
			},
			{
				title: "Signalement",
				body: (
					<p>
						Toute demande relative à un contenu manifestement illicite, à une atteinte aux droits d’un tiers ou à une vulnérabilité de sécurité doit être adressée au
						canal de contact mis à disposition par WikiCard ou, lorsque la réglementation le prévoit, au fournisseur d’hébergement.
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
					<ArrowLeft size={16} />
					Retour à WikiCard
				</Link>

				<span>WIKICARD / LEGAL</span>
			</header>

			<main className="legal-page">
				<div className="legal-title">
					<div>
						<span className="eyebrow">{page.kicker}</span>
						<h1>{page.title}</h1>
						<p>Version du 25 septembre 2026</p>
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
			</main>

			<SiteFooter />
		</div>
	);
}
