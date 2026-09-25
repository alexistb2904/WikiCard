import { Link } from "@tanstack/react-router";
import {
	ArrowLeft,
	ArrowRight,
	BookOpen,
	Check,
	Coins,
	ExternalLink,
	Gamepad2,
	Layers3,
	MessageCircle,
	ShieldCheck,
	Smartphone,
	Sparkles,
	Swords,
	Users,
} from "lucide-react";
import { BrandMark } from "../components/BrandMark";
import { SiteFooter } from "../components/SiteFooter";

const comparison = [
	{
		icon: Coins,
		title: "Un jeu sans achat d’objets virtuels en argent réel",
		wikicard:
			"La version actuelle de WikiCard ne vend ni cartes, ni packs, ni crédits contre de l’argent réel. La progression reste entièrement dans le jeu.",
		wikimasters:
			"Les CGU de WikiMasters indiquent que le service peut proposer des achats de paquets ou d’objets virtuels, avec Stripe sur le web et les stores sur mobile.",
		why: "Si vous cherchez surtout un jeu de collection sans boutique payante, c’est l’un des choix les plus visibles de WikiCard.",
	},
	{
		icon: Sparkles,
		title: "Des ouvertures de packs pensées comme un moment de jeu",
		wikicard:
			"Les cartes rares déclenchent une mise en scène dédiée : révélation progressive, effets de rareté, particules et transitions adaptées au niveau de la carte.",
		wikimasters:
			"WikiMasters propose lui aussi l’ouverture de paquets. WikiCard pousse volontairement plus loin la mise en scène de chaque révélation.",
		why: "Le but est que tirer une carte rare se ressente immédiatement, et pas seulement dans une ligne de statistiques.",
	},
	{
		icon: Swords,
		title: "Des decks de 5 cartes et des combats plus proches d’un TCG",
		wikicard:
			"Vous construisez un deck de cinq cartes, puis jouez des combats au tour par tour. Le profil et la vitrine de l’adversaire restent accessibles pendant le duel.",
		wikimasters:
			"WikiMasters présente ses duels comme un quiz tiré de vos propres cartes, où l’attaque marque et la défense encaisse.",
		why: "WikiCard prend une direction plus proche d’un jeu de cartes à collectionner classique, avec un deck préparé avant le combat.",
	},
	{
		icon: Users,
		title: "Une couche sociale qui sert vraiment la collection",
		wikicard:
			"Amis, profils, statistiques, guildes et vitrine publique de cinq cartes. Les échanges peuvent inclure un message à la proposition comme à la réponse.",
		wikimasters:
			"WikiMasters propose également amis, messagerie, échanges, guildes et classement.",
		why: "WikiCard ajoute une logique de vitrine et fait de l’échange un vrai dialogue autour des cartes, pas seulement une transaction.",
	},
	{
		icon: MessageCircle,
		title: "Une messagerie volontairement légère",
		wikicard:
			"Les messages privés entre amis sont éphémères : ils deviennent inaccessibles après sept jours et sont supprimés automatiquement.",
		wikimasters:
			"WikiMasters annonce une messagerie intégrée entre amis. Sa politique de conservation peut évoluer indépendamment de WikiCard.",
		why: "WikiCard garde la messagerie centrée sur le jeu au lieu d’essayer de devenir un réseau social généraliste.",
	},
	{
		icon: Smartphone,
		title: "Une expérience web installable sur mobile",
		wikicard:
			"WikiCard est installable comme PWA. Le jeu reste connecté, mais la collection peut rester consultable hors ligne lorsqu’elle a déjà été mise en cache.",
		wikimasters:
			"WikiMasters existe sur le web et ses conditions mentionnent aussi des achats intégrés via Apple ou Google. Cette page ne prétend pas comparer ses éventuelles apps natives.",
		why: "Sur WikiCard, la même interface est pensée pour fonctionner du desktop au mobile sans imposer une application séparée.",
	},
	{
		icon: Gamepad2,
		title: "Une direction artistique assumée : un jeu avant d’être un catalogue",
		wikicard:
			"Navigation, cartes, decks, marché, combats et ouvertures partagent le même langage visuel, avec animations, états interactifs et responsive mobile.",
		wikimasters:
			"WikiMasters couvre déjà beaucoup de fonctions de jeu. WikiCard se différencie surtout par une direction visuelle plus démonstrative et plus proche d’un jeu vidéo.",
		why: "C’est subjectif, mais c’est aussi le parti pris central du projet : rendre chaque action plus lisible, plus tactile et plus mémorable.",
	},
];

const faqs = [
	{
		q: "WikiCard est-il une alternative à WikiMaster / WikiMasters ?",
		a: "Oui. WikiCard part de la même idée générale — transformer des sujets Wikipédia en cartes à collectionner — mais avec sa propre interface, ses propres règles, ses propres statistiques, ses combats, ses guildes, son marché et son système social.",
	},
	{
		q: "WikiCard est-il gratuit ?",
		a: "La version actuelle de WikiCard ne propose pas d’achat de cartes, packs ou crédits contre de l’argent réel. Le compte et la progression reposent sur le jeu lui-même.",
	},
	{
		q: "Quelle est la différence la plus visible entre WikiMasters et WikiCard ?",
		a: "WikiCard pousse davantage la présentation façon jeu vidéo : ouvertures de packs mises en scène, raretés visuelles, decks de cinq cartes, combats au tour par tour, profils avec vitrine et interface pensée pour le mobile.",
	},
	{
		q: "Est-ce que WikiCard reprend les comptes ou les cartes de WikiMasters ?",
		a: "Non. Les deux services sont indépendants. Un compte, une collection ou une progression WikiMasters ne sont pas transférés automatiquement vers WikiCard.",
	},
	{
		q: "WikiCard est-il affilié à WikiMasters ?",
		a: "Non. WikiCard est un projet indépendant. WikiMasters et wiki-masters.com appartiennent à leurs propriétaires respectifs et ne sont ni édités ni exploités par WikiCard.",
	},
];

export function WikiMasterVsWikiCardPage() {
	return (
		<div className="compare-page">
			<header className="compare-topbar">
				<Link to="/" className="compare-back">
					<ArrowLeft size={16} />
					Retour à WikiCard
				</Link>
				<BrandMark wordmark />
				<a className="compare-top-cta" href="/#auth-entry">
					Jouer à WikiCard <ArrowRight size={15} />
				</a>
			</header>

			<main>
				<section className="compare-hero" aria-labelledby="compare-title">
					<div className="compare-hero-copy">
						<span className="compare-kicker">COMPARATIF · MIS À JOUR LE 25 SEPTEMBRE 2026</span>
						<h1 id="compare-title">
							WikiMaster vs WikiCard :
							<br />
							<span>même idée de départ, autre expérience.</span>
						</h1>
						<p className="compare-lead">
							Vous cherchiez <strong>WikiMaster</strong>, <strong>Wiki Masters</strong>, <strong>WikiMasters</strong> ou <strong>wiki-masters.com</strong> ? Les deux
							projets transforment Wikipédia en jeu de cartes. La différence se joue surtout dans la manière de collectionner, de combattre et de vivre chaque ouverture.
						</p>
						<div className="compare-actions">
							<a className="compare-primary" href="/#auth-entry">
								Essayer WikiCard gratuitement <ArrowRight size={17} />
							</a>
							<a className="compare-secondary" href="https://www.wiki-masters.com/" target="_blank" rel="noreferrer">
								Voir WikiMasters <ExternalLink size={15} />
							</a>
						</div>
						<p className="compare-disclaimer">
							Comparatif éditorial fondé sur les fonctions publiquement visibles de WikiMasters et sur la version actuelle de WikiCard. Sources WikiMasters :{" "}
							<a href="https://www.wiki-masters.com/signup" target="_blank" rel="noreferrer">présentation du service</a> et{" "}
							<a href="https://www.wiki-masters.com/terms" target="_blank" rel="noreferrer">conditions d’utilisation</a>. WikiCard n’est pas affilié à WikiMasters.
						</p>
					</div>

					<div className="compare-scorecard" aria-label="Résumé des partis pris de WikiCard">
						<div className="compare-scorecard-head">
							<BrandMark compact />
							<div>
								<span>WIKICARD</span>
								<strong>Le parti pris</strong>
							</div>
						</div>
						<ul>
							<li>
								<Check size={16} /> Pas d’achat d’objets virtuels en argent réel actuellement
							</li>
							<li>
								<Check size={16} /> Ouvertures de packs animées et raretés mises en scène
							</li>
							<li>
								<Check size={16} /> Decks de 5 cartes et combats au tour par tour
							</li>
							<li>
								<Check size={16} /> Vitrine de profil, amis, échanges et messages éphémères
							</li>
							<li>
								<Check size={16} /> PWA responsive avec consultation de collection hors ligne
							</li>
						</ul>
					</div>
				</section>

				<section className="compare-context" aria-labelledby="same-start-title">
					<div>
						<span className="compare-section-index">01 / LE POINT DE DÉPART</span>
						<h2 id="same-start-title">WikiMasters n’est pas “vide”. C’est justement pour ça que la comparaison est intéressante.</h2>
					</div>
					<p>
						WikiMasters propose déjà des packs, une collection, des duels, des échanges, des enchères, des guildes, des amis, une messagerie et des classements. WikiCard
						ne prétend donc pas avoir inventé chacune de ces briques. Le projet essaie plutôt de les assembler avec une expérience plus proche d’un vrai TCG moderne.
					</p>
				</section>

				<section className="compare-points" aria-labelledby="points-title">
					<div className="compare-section-heading">
						<span className="compare-section-index">02 / POINT PAR POINT</span>
						<h2 id="points-title">Pourquoi certains joueurs préféreront WikiCard.</h2>
						<p>Pas de faux “X n’existe pas chez eux”. On compare ce qui change réellement dans l’expérience.</p>
					</div>

					<div className="compare-list">
						{comparison.map((item, index) => {
							const Icon = item.icon;
							return (
								<article className="compare-item" key={item.title}>
									<div className="compare-item-title">
										<span>{String(index + 1).padStart(2, "0")}</span>
										<Icon size={22} />
										<h3>{item.title}</h3>
									</div>
									<div className="compare-columns">
										<div className="compare-column compare-column-wikicard">
											<span>WikiCard</span>
											<p>{item.wikicard}</p>
										</div>
										<div className="compare-column">
											<span>WikiMasters</span>
											<p>{item.wikimasters}</p>
										</div>
									</div>
									<p className="compare-why">{item.why}</p>
								</article>
							);
						})}
					</div>
				</section>

				<section className="compare-feature-band" aria-labelledby="feature-band-title">
					<div>
						<span className="compare-section-index">03 / CE QUI CHANGE AU QUOTIDIEN</span>
						<h2 id="feature-band-title">Une collection qui ressemble moins à une base de données, plus à un jeu.</h2>
						<p>
							Le meilleur moyen de comprendre la différence reste de jouer quelques minutes : ouvrir un pack, regarder une rareté apparaître, composer un deck, visiter
							le profil d’un ami puis lancer un combat.
						</p>
					</div>
					<div className="compare-mini-grid">
						<div>
							<BookOpen size={20} />
							<strong>Collection</strong>
							<span>Tri, rareté, statistiques et détails encyclopédiques.</span>
						</div>
						<div>
							<Layers3 size={20} />
							<strong>Decks</strong>
							<span>Cinq cartes, édition rapide et filtres adaptés aux grosses collections.</span>
						</div>
						<div>
							<ShieldCheck size={20} />
							<strong>Profils</strong>
							<span>Vitrine choisie manuellement et statistiques de joueur.</span>
						</div>
						<div>
							<Swords size={20} />
							<strong>Combats</strong>
							<span>Interface dédiée desktop/mobile avec infos adversaire accessibles.</span>
						</div>
					</div>
				</section>

				<section className="compare-faq" aria-labelledby="faq-title">
					<div className="compare-section-heading">
						<span className="compare-section-index">04 / QUESTIONS FRÉQUENTES</span>
						<h2 id="faq-title">WikiMaster, Wiki Masters, WikiMasters… et WikiCard.</h2>
					</div>
					<div className="compare-faq-list">
						{faqs.map((faq) => (
							<details key={faq.q}>
								<summary>{faq.q}</summary>
								<p>{faq.a}</p>
							</details>
						))}
					</div>
				</section>

				<section className="compare-final-cta">
					<div>
						<span className="compare-kicker">ENVIE DE VOIR LA DIFFÉRENCE ?</span>
						<h2>Ouvrez votre premier pack sur WikiCard.</h2>
						<p>Aucune carte à acheter pour commencer. Créez votre compte, récupérez vos packs et faites-vous votre propre avis.</p>
					</div>
					<a href="/#auth-entry">
						Créer ma collection <ArrowRight size={18} />
					</a>
				</section>
			</main>

			<SiteFooter />
		</div>
	);
}
