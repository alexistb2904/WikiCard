import { useEffect } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, BookOpen, Check, Coins, ExternalLink, Gamepad2, Layers3, ShieldCheck, Sparkles, Swords } from "lucide-react";

import { BrandMark } from "../components/BrandMark";
import { SiteFooter } from "../components/SiteFooter";

const SEO_TITLE = "Alternative à WikiMaster, Wiki-Pick & WikiTCG | WikiCard";
const SEO_DESCRIPTION =
	"Vous cherchez une alternative à WikiMaster, Wiki-Pick.com ou WikiTCG (wikitcg.net / wiki-tcg.com) ? Découvrez WikiCard, un jeu de cartes inspiré de Wikipédia.";

const comparison = [
	{
		icon: Coins,
		title: "Un jeu sans achat d’objets virtuels en argent réel",
		wikicard: "La version actuelle de WikiCard ne vend ni cartes, ni packs, ni crédits contre de l’argent réel. La progression reste entièrement dans le jeu.",
		wikimasters: "Les CGU de WikiMasters indiquent que le service peut proposer des achats de paquets ou d’objets virtuels, avec Stripe sur le web et les stores sur mobile.",
		why: "Si vous cherchez surtout un jeu de collection sans boutique payante, c’est l’un des choix les plus visibles de WikiCard.",
	},
	{
		icon: Sparkles,
		title: "Des ouvertures de packs pensées comme un moment de jeu",
		wikicard: "Les cartes rares déclenchent une mise en scène dédiée : révélation progressive, effets de rareté, particules et transitions adaptées au niveau de la carte.",
		wikimasters: "WikiMasters propose lui aussi l’ouverture de paquets. WikiCard pousse volontairement plus loin la mise en scène de chaque révélation.",
		why: "Le but est que tirer une carte rare se ressente immédiatement, et pas seulement dans une ligne de statistiques.",
	},
	{
		icon: Swords,
		title: "Des decks de 5 cartes et des combats plus proches d’un TCG",
		wikicard: "Vous construisez un deck de cinq cartes, puis jouez des combats au tour par tour. Le profil et la vitrine de l’adversaire restent accessibles pendant le duel.",
		wikimasters: "WikiMasters présente ses duels comme un quiz tiré de vos propres cartes, où l’attaque marque et la défense encaisse.",
		why: "WikiCard prend une direction plus proche d’un jeu de cartes à collectionner classique, avec un deck préparé avant le combat.",
	},
	{
		icon: Gamepad2,
		title: "Une direction artistique assumée : un jeu avant d’être un catalogue",
		wikicard: "Navigation, cartes, decks, marché, combats et ouvertures partagent le même langage visuel, avec animations, états interactifs et responsive mobile.",
		wikimasters:
			"WikiMasters couvre déjà beaucoup de fonctions de jeu. WikiCard se différencie surtout par une direction visuelle plus démonstrative et plus proche d’un jeu vidéo.",
		why: "C’est subjectif, mais c’est aussi le parti pris central du projet : rendre chaque action plus lisible, plus tactile et plus mémorable.",
	},
];

const alternativeTargets = [
	{
		icon: BookOpen,
		title: "Alternative à WikiMaster et WikiMasters",
		copy: (
			<>
				Si vous recherchez une <strong>alternative à WikiMaster</strong>, une <strong>alternative à WikiMasters</strong> ou une alternative à<strong> Wiki Masters</strong>,
				WikiCard reprend l’idée d’une collection construite autour de contenus encyclopédiques tout en proposant sa propre économie, ses propres cartes, ses decks, ses
				combats, ses quêtes, ses guildes et son marché.
			</>
		),
		queries: "Recherches associées : alternative WikiMaster · alternative WikiMasters · jeu comme WikiMaster",
	},
	{
		icon: Layers3,
		title: "Alternative à Wiki-Pick.com et Wiki Pick",
		copy: (
			<>
				Vous avez connu <strong>Wiki-Pick.com</strong>, <strong>Wiki-Pick</strong> ou cherchez simplement un autre jeu de cartes basé sur Wikipédia ? WikiCard constitue une
				option indépendante à découvrir directement dans le navigateur, avec une collection persistante et plusieurs systèmes de jeu autour des cartes.
			</>
		),
		queries: "Recherches associées : alternative à Wiki-Pick · alternative Wiki-Pick.com · alternative Wiki Pick",
	},
	{
		icon: Swords,
		title: "Alternative à WikiTCG, wikitcg.net et wiki-tcg.com",
		copy: (
			<>
				Si votre recherche est <strong>alternative à WikiTCG</strong>, <strong>alternative à wikitcg.net</strong> ou <strong>alternative à wiki-tcg.com</strong>, WikiCard
				se place dans le même grand univers des jeux de cartes inspirés de Wikipédia, mais avec son propre fonctionnement, son identité visuelle et sa propre progression.
			</>
		),
		queries: "Recherches associées : alternative WikiTCG · alternative wikitcg.net · alternative wiki-tcg.com · jeu comme WikiTCG",
	},
];

const faqs = [
	{
		q: "Quelle alternative à WikiMaster existe en 2026 ?",
		a: "WikiCard est une alternative indépendante à WikiMaster / WikiMasters. Le jeu part de la même idée générale — transformer des sujets Wikipédia en cartes à collectionner — mais avec sa propre interface, ses propres règles, ses combats, ses guildes et son marché.",
	},
	{
		q: "Existe-t-il une alternative gratuite à WikiMaster ?",
		a: "Oui. La version actuelle de WikiCard permet de jouer sans acheter de cartes, de packs ou de crédits contre de l’argent réel. La progression repose sur les mécaniques du jeu.",
	},
	{
		q: "Quelle alternative à Wiki-Pick.com peut-on essayer ?",
		a: "WikiCard peut être essayé comme alternative indépendante à Wiki-Pick.com ou Wiki-Pick si vous recherchez un jeu de collection de cartes basé sur des sujets encyclopédiques et jouable directement dans le navigateur.",
	},
	{
		q: "Quelle alternative à WikiTCG ou wiki-tcg.com existe ?",
		a: "WikiCard est une autre proposition indépendante dans l’univers des jeux de cartes inspirés de Wikipédia. Si vous cherchez une alternative à WikiTCG, wiki-tcg.com ou wikitcg.net, vous pouvez créer une collection WikiCard et comparer les expériences par vous-même.",
	},
	{
		q: "WikiCard est-il gratuit ?",
		a: "La version actuelle de WikiCard ne propose pas d’achat de cartes, packs ou crédits contre de l’argent réel. Le compte et la progression reposent sur le jeu lui-même.",
	},
	{
		q: "Quelle est la différence la plus visible entre WikiMasters et WikiCard ?",
		a: "WikiCard pousse davantage la présentation façon jeu vidéo : ouvertures de packs mises en scène, raretés visuelles, decks de cinq cartes et combats au tour par tour.",
	},
	{
		q: "Est-ce que WikiCard reprend les comptes ou les cartes des autres jeux ?",
		a: "Non. WikiCard est indépendant. Les comptes, collections et progressions provenant de WikiMasters, Wiki-Pick ou WikiTCG ne sont pas transférés automatiquement vers WikiCard.",
	},
	{
		q: "WikiCard est-il affilié à WikiMasters, Wiki-Pick ou WikiTCG ?",
		a: "Non. WikiCard est un projet indépendant. Les noms WikiMasters, Wiki-Pick, WikiTCG ainsi que leurs domaines respectifs appartiennent à leurs propriétaires et ne sont ni édités ni exploités par WikiCard.",
	},
];

const structuredData = {
	"@context": "https://schema.org",
	"@graph": [
		{
			"@type": "WebPage",
			name: SEO_TITLE,
			headline: "Alternative à WikiMaster, Wiki-Pick et WikiTCG : découvrez WikiCard",
			description: SEO_DESCRIPTION,
			inLanguage: "fr-FR",
			dateModified: "2026-09-27",
			about: [
				{ "@type": "Thing", name: "Alternative à WikiMaster" },
				{ "@type": "Thing", name: "Alternative à WikiMasters" },
				{ "@type": "Thing", name: "Alternative à Wiki-Pick.com" },
				{ "@type": "Thing", name: "Alternative à WikiTCG" },
				{ "@type": "Thing", name: "Alternative à wikitcg.net" },
				{ "@type": "Thing", name: "Alternative à wiki-tcg.com" },
			],
		},
		{
			"@type": "FAQPage",
			mainEntity: faqs.map((faq) => ({
				"@type": "Question",
				name: faq.q,
				acceptedAnswer: {
					"@type": "Answer",
					text: faq.a,
				},
			})),
		},
	],
};

function useSeoMetadata() {
	useEffect(() => {
		const previousTitle = document.title;
		document.title = SEO_TITLE;

		const upsertMeta = (name: string, content: string, attribute: "name" | "property" = "name") => {
			let element = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${name}"]`);
			const created = !element;

			if (!element) {
				element = document.createElement("meta");
				element.setAttribute(attribute, name);
				document.head.appendChild(element);
			}

			const previousContent = element.getAttribute("content");
			element.setAttribute("content", content);

			return () => {
				if (created) {
					element?.remove();
				} else if (element && previousContent !== null) {
					element.setAttribute("content", previousContent);
				}
			};
		};

		const cleanups = [
			upsertMeta("description", SEO_DESCRIPTION),
			upsertMeta("robots", "index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1"),
			upsertMeta("og:title", SEO_TITLE, "property"),
			upsertMeta("og:description", SEO_DESCRIPTION, "property"),
			upsertMeta("og:type", "website", "property"),
			upsertMeta("twitter:card", "summary_large_image"),
			upsertMeta("twitter:title", SEO_TITLE),
			upsertMeta("twitter:description", SEO_DESCRIPTION),
		];

		return () => {
			document.title = previousTitle;
			cleanups.reverse().forEach((cleanup) => cleanup());
		};
	}, []);
}

export function WikiMasterVsWikiCardPage() {
	useSeoMetadata();

	return (
		<div className="compare-page">
			<script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }} />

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
						<h1 id="compare-title">
							Alternative à WikiMaster, Wiki-Pick ou WikiTCG ?
							<br />
							<span>Découvrez WikiCard.</span>
						</h1>
						<p className="compare-lead">
							Vous cherchez une <strong>alternative à WikiMaster</strong>, <strong>WikiMasters</strong>, <strong>Wiki-Pick.com</strong> ou <strong>WikiTCG</strong> ?
							WikiCard est un jeu indépendant inspiré de Wikipédia, avec ses propres cartes, packs, combats, quêtes, guildes, échanges, enchères et progression. Cette
							page vous aide aussi si vous avez recherché <strong>alternative à wikitcg.net</strong>, <strong>alternative à wiki-tcg.com</strong> ou simplement un{" "}
							<strong>jeu comme WikiMaster</strong> basé sur une collection encyclopédique.
						</p>

						<div className="compare-actions">
							<a className="compare-primary" href="/#auth-entry">
								Essayer WikiCard gratuitement <ArrowRight size={17} />
							</a>
						</div>

						<p className="compare-disclaimer">
							WikiCard est un projet indépendant. Les noms WikiMasters, Wiki-Pick et WikiTCG ainsi que les domaines mentionnés sur cette page appartiennent à leurs
							propriétaires respectifs. Les comparaisons détaillées ci-dessous portent uniquement sur les éléments de WikiMasters que nous avons choisi de présenter.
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
						</ul>
					</div>
				</section>

				<section className="compare-context" aria-labelledby="alternatives-title">
					<div>
						<span className="compare-section-index">01 / LES ALTERNATIVES RECHERCHÉES</span>
						<h2 id="alternatives-title">Un autre jeu de cartes Wikipédia à essayer.</h2>
					</div>
					<p>
						WikiCard s’adresse aux joueurs qui recherchent une autre expérience de collection autour de Wikipédia. Que vous arriviez après une recherche sur WikiMaster,
						Wiki-Pick ou WikiTCG, vous pouvez tester WikiCard sans transférer de compte ni de collection et vous faire votre propre avis.
					</p>
				</section>

				<section className="compare-points" aria-labelledby="seo-alternatives-title">
					<div className="compare-section-heading">
						<span className="compare-section-index">02 / ALTERNATIVE À WIKIMASTER, WIKI-PICK ET WIKITCG</span>
						<h2 id="seo-alternatives-title">Vous cherchez une alternative à l’un de ces jeux ?</h2>
						<p>
							Les noms ci-dessous correspondent aux recherches les plus proches de WikiCard. Chaque service reste indépendant : l’objectif est de vous aider à trouver
							une autre option, pas de faire croire qu’il s’agit du même jeu.
						</p>
					</div>

					<div className="compare-list">
						{alternativeTargets.map((item, index) => {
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
											<p>{item.copy}</p>
										</div>
										<div className="compare-column">
											<span>Requêtes proches</span>
											<p>{item.queries}</p>
										</div>
									</div>
								</article>
							);
						})}
					</div>
				</section>

				<section className="compare-context" aria-labelledby="same-start-title">
					<div>
						<span className="compare-section-index">03 / COMPARATIF WIKIMASTER</span>
						<h2 id="same-start-title">WikiCard face à WikiMasters : un point de départ proche, une expérience différente.</h2>
					</div>
					<p>
						WikiMasters propose déjà des packs, une collection, des duels, des échanges, des enchères, des guildes, des amis, une messagerie et des classements.
						WikiCard ne prétend donc pas avoir inventé chacune de ces briques. Le projet essaie plutôt de les assembler avec une expérience plus proche d’un TCG
						moderne.
					</p>
				</section>

				<section className="compare-points" aria-labelledby="points-title">
					<div className="compare-section-heading">
						<span className="compare-section-index">04 / WIKIMASTER VS WIKICARD</span>
						<h2 id="points-title">Pourquoi essayer WikiCard comme alternative à WikiMaster.</h2>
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
						<span className="compare-section-index">05 / CE QUI CHANGE AU QUOTIDIEN</span>
						<h2 id="feature-band-title">Une collection qui ressemble moins à une base de données, plus à un jeu.</h2>
						<p>
							Le meilleur moyen de comprendre la différence reste de jouer quelques minutes : ouvrir un pack, regarder une rareté apparaître, composer un deck,
							visiter le profil d’un ami puis lancer un combat.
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
						<span className="compare-section-index">06 / QUESTIONS FRÉQUENTES</span>
						<h2 id="faq-title">Alternatives à WikiMaster, Wiki-Pick et WikiTCG : questions fréquentes.</h2>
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
						<span className="compare-kicker">ENVIE D’ESSAYER UNE AUTRE ALTERNATIVE ?</span>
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
