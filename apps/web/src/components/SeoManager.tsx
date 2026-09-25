import { useEffect } from "react";
import { useRouterState } from "@tanstack/react-router";

type SeoPage = {
	title: string;
	description: string;
	canonicalPath: string;
	indexable: boolean;
};

const HOME_TITLE = "WikiCard - Jeu de cartes à collectionner inspiré de Wikipédia";
const HOME_DESCRIPTION =
	"WikiCard transforme Wikipédia en jeu de cartes à collectionner : ouvrez des packs, découvrez des sujets, construisez vos decks, rejoignez une guilde et affrontez d’autres joueurs.";

const PUBLIC_PAGES: Record<string, SeoPage> = {
	"/": {
		title: HOME_TITLE,
		description: HOME_DESCRIPTION,
		canonicalPath: "/",
		indexable: true,
	},
	"/privacy": {
		title: "Politique de confidentialité | WikiCard",
		description: "Découvrez comment WikiCard traite, protège et conserve les données liées aux comptes et à la progression des joueurs.",
		canonicalPath: "/privacy",
		indexable: true,
	},
	"/data-rights": {
		title: "Vos droits & données | WikiCard",
		description: "Informations sur l’accès, la rectification, l’effacement, la limitation et la portabilité des données personnelles dans WikiCard.",
		canonicalPath: "/data-rights",
		indexable: true,
	},
	"/cookies": {
		title: "Cookies & stockage | WikiCard",
		description: "Informations sur les cookies nécessaires à l’authentification et les préférences locales utilisées par WikiCard.",
		canonicalPath: "/cookies",
		indexable: true,
	},
	"/terms": {
		title: "Conditions générales d’utilisation | WikiCard",
		description: "Consultez les conditions d’utilisation de WikiCard, jeu de cartes à collectionner inspiré de contenus encyclopédiques.",
		canonicalPath: "/terms",
		indexable: true,
	},
	"/community-rules": {
		title: "Règles de la communauté | WikiCard",
		description: "Règles de fair-play, de sécurité et de comportement applicables aux joueurs, guildes, combats et marché WikiCard.",
		canonicalPath: "/community-rules",
		indexable: true,
	},
	"/legal": {
		title: "Mentions légales | WikiCard",
		description: "Informations légales, propriété intellectuelle, hébergement et responsabilités liées au service WikiCard.",
		canonicalPath: "/legal",
		indexable: true,
	},
	"/alternative-wikimaster": {
		title: "Alternative à WikiMaster : WikiCard face à WikiMasters",
		description: "Alternative à WikiMaster : découvrez WikiCard, une alternative indépendante à WikiMasters avec packs, collection, decks, combats et progression gratuite.",
		canonicalPath: "/alternative-wikimaster",
		indexable: true,
	},
};

const PRIVATE_TITLES: Array<[RegExp, string]> = [
	[/^\/play(?:\/|$)/, "Packs"],
	[/^\/collection(?:\/|$)/, "Collection"],
	[/^\/library(?:\/|$)/, "Librairie"],
	[/^\/market(?:\/|$)/, "Marché"],
	[/^\/quests(?:\/|$)/, "Quêtes"],
	[/^\/profile(?:\/|$)/, "Profil"],
	[/^\/battle(?:\/|$)/, "Combat"],
	[/^\/guilds(?:\/|$)/, "Guildes"],
	[/^\/leaderboard(?:\/|$)/, "Classement"],
	[/^\/admin(?:\/|$)/, "Administration"],
];

function upsertMeta(attribute: "name" | "property", key: string, content: string) {
	let element = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`);
	if (!element) {
		element = document.createElement("meta");
		element.setAttribute(attribute, key);
		document.head.appendChild(element);
	}
	element.dataset.wikicardSeo = "true";
	element.content = content;
}

function upsertLink(rel: string, href: string) {
	let element = document.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"][data-wikicard-seo="true"]`);
	if (!element) {
		element = document.createElement("link");
		element.rel = rel;
		element.dataset.wikicardSeo = "true";
		document.head.appendChild(element);
	}
	element.href = href;
}

function removeSeoLink(rel: string) {
	document.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"][data-wikicard-seo="true"]`)?.remove();
}

function absoluteOrigin() {
	const configured = String(import.meta.env.VITE_SITE_URL ?? "")
		.trim()
		.replace(/\/$/, "");
	return configured || window.location.origin.replace(/\/$/, "");
}

function structuredData(page: SeoPage, origin: string) {
	const url = `${origin}${page.canonicalPath}`;
	if (page.canonicalPath === "/") {
		return [
			{
				"@context": "https://schema.org",
				"@type": "WebSite",
				name: "WikiCard",
				alternateName: "Wiki Card",
				url,
				description: page.description,
				inLanguage: "fr-FR",
			},
			{
				"@context": "https://schema.org",
				"@type": "VideoGame",
				name: "WikiCard",
				url,
				description: page.description,
				image: `${origin}/brand-logo.png`,
				applicationCategory: "Game",
				operatingSystem: "Web",
				gamePlatform: "Navigateur web",
				genre: ["Jeu de cartes à collectionner", "Jeu encyclopédique"],
				playMode: ["SinglePlayer", "MultiPlayer"],
				isAccessibleForFree: true,
				inLanguage: "fr-FR",
			},
		];
	}
	if (page.canonicalPath === "/alternative-wikimaster") {
		return [
			{
				"@context": "https://schema.org",
				"@type": "WebPage",
				name: page.title,
				url,
				description: page.description,
				inLanguage: "fr-FR",
				isPartOf: { "@type": "WebSite", name: "WikiCard", url: `${origin}/` },
				keywords: ["alternative WikiMaster", "alternative à WikiMaster", "alternative WikiMasters", "WikiMaster alternative", "WikiCard", "WikiMasters"],
				about: [
					{ "@type": "VideoGame", name: "WikiCard", url: `${origin}/` },
					{ "@type": "VideoGame", name: "WikiMasters", url: "https://www.wiki-masters.com/" },
				],
			},
			{
				"@context": "https://schema.org",
				"@type": "FAQPage",
				mainEntity: [
					{
						"@type": "Question",
						name: "Quelle alternative à WikiMaster existe en 2026 ?",
						acceptedAnswer: { "@type": "Answer", text: "WikiCard est une alternative indépendante à WikiMaster / WikiMasters qui transforme elle aussi des sujets Wikipédia en cartes à collectionner, avec ses propres règles et fonctionnalités." },
					},
					{
						"@type": "Question",
						name: "Existe-t-il une alternative gratuite à WikiMaster ?",
						acceptedAnswer: { "@type": "Answer", text: "Oui. La version actuelle de WikiCard permet de jouer sans acheter de cartes, packs ou crédits contre de l’argent réel." },
					},
					{
						"@type": "Question",
						name: "WikiCard est-il affilié à WikiMasters ?",
						acceptedAnswer: { "@type": "Answer", text: "Non. WikiCard est un projet indépendant et n’est pas affilié à WikiMasters ou wiki-masters.com." },
					},
				],
			},
		];
	}
	return {
		"@context": "https://schema.org",
		"@type": "WebPage",
		name: page.title.replace(" | WikiCard", ""),
		url,
		description: page.description,
		inLanguage: "fr-FR",
		isPartOf: { "@type": "WebSite", name: "WikiCard", url: `${origin}/` },
	};
}

export function SeoManager() {
	const pathname = useRouterState({ select: (state) => state.location.pathname });

	useEffect(() => {
		const origin = absoluteOrigin();
		const publicPage = PUBLIC_PAGES[pathname];
		const privateLabel = PRIVATE_TITLES.find(([pattern]) => pattern.test(pathname))?.[1] ?? "WikiCard";
		const page: SeoPage =
			publicPage ??
			(pathname === "/login"
				? { ...PUBLIC_PAGES["/"]!, canonicalPath: "/", indexable: false }
				: {
						title: `${privateLabel} | WikiCard`,
						description: "Espace de jeu privé WikiCard.",
						canonicalPath: pathname,
						indexable: false,
					});

		document.documentElement.lang = "fr-FR";
		document.title = page.title;

		upsertMeta("name", "description", page.description);
		const robots = page.indexable ? "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1" : "noindex, nofollow, noarchive";
		upsertMeta("name", "robots", robots);
		upsertMeta("name", "googlebot", robots);

		if (page.indexable) {
			document.head.querySelector("#wikicard-static-structured-data")?.remove();
			const canonical = `${origin}${page.canonicalPath}`;
			upsertLink("canonical", canonical);
			upsertMeta("property", "og:type", "website");
			upsertMeta("property", "og:site_name", "WikiCard");
			upsertMeta("property", "og:locale", "fr_FR");
			upsertMeta("property", "og:title", page.title);
			upsertMeta("property", "og:description", page.description);
			upsertMeta("property", "og:url", canonical);
			upsertMeta("property", "og:image", `${origin}/brand-logo.png`);
			upsertMeta("property", "og:image:alt", "Logo WikiCard");
			upsertMeta("name", "twitter:card", "summary");
			upsertMeta("name", "twitter:title", page.title);
			upsertMeta("name", "twitter:description", page.description);
			upsertMeta("name", "twitter:image", `${origin}/brand-logo.png`);
			upsertMeta("name", "twitter:image:alt", "Logo WikiCard");

			let script = document.head.querySelector<HTMLScriptElement>("#wikicard-structured-data");
			if (!script) {
				script = document.createElement("script");
				script.id = "wikicard-structured-data";
				script.type = "application/ld+json";
				document.head.appendChild(script);
			}
			script.textContent = JSON.stringify(structuredData(page, origin));
		} else {
			removeSeoLink("canonical");
			document.head.querySelector("#wikicard-structured-data")?.remove();
			for (const selector of ['meta[property^="og:"]', 'meta[name^="twitter:"]']) {
				document.head.querySelectorAll(selector).forEach((element) => element.remove());
			}
		}
	}, [pathname]);

	return null;
}
