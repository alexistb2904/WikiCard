import { calculateCardStats, calculateRarity, CARD_STATS_ENGINE_VERSION, type ArticleSignals } from "@wikicard/shared";
import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";
import { env } from "../lib/config.js";
import { evaluateWikipediaEligibility, evaluateWikipediaPreflight, type WikipediaRejectionReason } from "./wikipedia-eligibility.js";
import { invalidateLibraryCache } from "./catalog-cache.service.js";

const MEDIAWIKI_API = "https://fr.wikipedia.org/w/api.php";
const WIKIDATA_API = "https://www.wikidata.org/w/api.php";
const PAGEVIEWS_API = "https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/fr.wikipedia.org/all-access/user";
const MAX_WIKIMEDIA_CONCURRENCY = 2;
const MIN_REQUEST_SPACING_MS = 180;
const MAX_REQUEST_ATTEMPTS = 7;

let activeWikimediaRequests = 0;
let nextRequestAt = 0;
const requestWaiters: Array<() => void> = [];

function sleep(ms: number) {
	return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

async function acquireRequestSlot() {
	if (activeWikimediaRequests >= MAX_WIKIMEDIA_CONCURRENCY) {
		await new Promise<void>((resolve) => requestWaiters.push(resolve));
	}
	activeWikimediaRequests += 1;
	const delay = Math.max(0, nextRequestAt - Date.now());
	if (delay) await sleep(delay);
	nextRequestAt = Date.now() + MIN_REQUEST_SPACING_MS;
}

function releaseRequestSlot() {
	activeWikimediaRequests = Math.max(0, activeWikimediaRequests - 1);
	requestWaiters.shift()?.();
}

function retryAfterMs(value: string | null): number | null {
	if (!value) return null;
	const seconds = Number(value);
	if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
	const timestamp = Date.parse(value);
	return Number.isFinite(timestamp) ? Math.max(0, timestamp - Date.now()) : null;
}

function withMaxLag(input: URL | string): URL {
	const url = new URL(String(input));
	if ((url.hostname.endsWith("wikipedia.org") || url.hostname.endsWith("wikidata.org")) && url.pathname.endsWith("/w/api.php") && !url.searchParams.has("maxlag")) {
		url.searchParams.set("maxlag", "5");
	}
	return url;
}

interface SearchResult {
	pageid: number;
	title: string;
	snippet: string;
}
interface CatalogPage {
	pageid: number;
	title: string;
	extract: string;
	imageUrl: string | null;
	articleLength: number;
	url: string;
	description: string | null;
}

export class WikipediaScanCancelledError extends Error {
	constructor() {
		super("Wikipedia scan cancelled");
	}
}

async function fallbackUnlessCancelled<T>(promise: Promise<T>, fallback: T): Promise<T> {
	try {
		return await promise;
	} catch (error) {
		if (error instanceof WikipediaScanCancelledError) throw error;
		return fallback;
	}
}

function ymd(date: Date): string {
	return `${date.getUTCFullYear()}${String(date.getUTCMonth() + 1).padStart(2, "0")}${String(date.getUTCDate()).padStart(2, "0")}00`;
}

function avg(values: number[]): number {
	return values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;
}

function stddev(values: number[]): number {
	if (!values.length) return 0;
	const mean = avg(values);
	return Math.sqrt(avg(values.map((v) => (v - mean) ** 2)));
}

function normalize01(value: number, max: number): number {
	return Math.max(0, Math.min(1, value / max));
}

function keywordScore(text: string, terms: string[]): number {
	const source = text.toLocaleLowerCase("fr-FR");
	const hits = terms.reduce((sum, term) => sum + (source.includes(term) ? 1 : 0), 0);
	return Math.min(1, hits / Math.max(1, Math.min(4, terms.length)));
}

const ARTICLE_TYPE_RULES: Array<[string, string[]]> = [
	[
		"PERSON",
		["naissance en ", "décès en ", "acteur ", "actrice ", "chanteur ", "chanteuse ", "personnalité ", "footballeur ", "écrivain ", "homme politique", "femme politique"],
	],
	["PLACE", ["commune en france", "ville en france", "département français", "région française", "capitale", "île ", "montagne ", "cours d'eau"]],
	["FILM_TV", ["film ", "série télévisée", "émission de télévision", "personnage de série"]],
	["MUSIC", ["album musical", "chanson ", "groupe musical", "rappeur ", "chanteur ", "chanteuse "]],
	["VIDEO_GAME", ["jeu vidéo", "personnage de jeu vidéo", "développeur de jeux vidéo", "éditeur de jeux vidéo"]],
	["SPORT", ["club de football", "compétition de football", "sportif ", "sportive ", "football en france"]],
	["ORGANIZATION", ["entreprise ", "association ", "organisation ", "parti politique", "université "]],
	["SCIENCE", ["physique", "chimie", "mathématiques", "biologie", "astronomie", "médecine", "scientifique "]],
	["TECHNOLOGY", ["informatique", "logiciel", "site web", "réseau social", "intelligence artificielle", "internet"]],
	["HISTORY", ["histoire de france", "bataille", "guerre", "révolution", "empire", "dynastie"]],
	["NATURE", ["espèce", "genre (nom scientifique)", "animal", "plante", "oiseau", "mammifère", "poisson"]],
	["EVENT", ["festival", "événement sportif", "catastrophe", "élection", "manifestation"]],
	["WORK", ["roman ", "bande dessinée", "manga", "œuvre littéraire", "livre paru"]],
];

const INFOBOX_TYPE_RULES: Array<[string, string[]]> = [
	["PERSON", ["biographie", "personnalité", "acteur", "actrice", "artiste", "chanteur", "chanteuse", "rappeur", "footballeur", "sportif", "joueur", "politique", "écrivain"]],
	["VIDEO_GAME", ["jeu vidéo", "personnage de jeu vidéo"]],
	["FILM_TV", ["film", "série télévisée", "émission de télévision", "télévision"]],
	["MUSIC", ["album", "chanson", "musique", "groupe musical"]],
	["SPORT", ["club sportif", "équipe de football", "compétition sportive"]],
	["ORGANIZATION", ["entreprise", "organisation", "association", "université", "parti politique"]],
	["PLACE", ["commune", "ville", "pays", "localité", "montagne", "cours d'eau", "île", "géographie"]],
	["NATURE", ["taxobox", "espèce", "plante", "animal"]],
	["WORK", ["livre", "roman", "bande dessinée", "manga", "œuvre"]],
	["EVENT", ["événement", "festival", "élection"]],
];

function infoboxTypeHint(wikitext: string): string | null {
	const lead = wikitext.slice(0, 16_000);
	const names = [...lead.matchAll(/\{\{\s*Infobox\s+([^|}\n]+)/gi)].map((match) => match[1] ?? "");
	if (/\{\{\s*Taxobox\b/i.test(lead)) names.push("taxobox");
	for (const rawName of names.slice(0, 8)) {
		const name = rawName.replace(/\s+/g, " ").trim().toLocaleLowerCase("fr-FR");
		for (const [type, terms] of INFOBOX_TYPE_RULES) {
			if (terms.some((term) => name.includes(term))) return type;
		}
	}
	return null;
}

function classifyArticleType(title: string, extract: string, categories: string[], wikitext = ""): string {
	const infoboxHint = infoboxTypeHint(wikitext);
	if (infoboxHint) return infoboxHint;
	const source = `${title} ${extract} ${categories.join(" ")}`.toLocaleLowerCase("fr-FR");
	let best = "OTHER";
	let bestScore = 0;
	for (const [type, terms] of ARTICLE_TYPE_RULES) {
		const score = terms.reduce((sum, term) => sum + (source.includes(term) ? 1 : 0), 0);
		if (score > bestScore) {
			best = type;
			bestScore = score;
		}
	}
	return best;
}

export function shortWikipediaDescription(extract: string): string {
	const normalized = extract.replace(/\s+/g, " ").trim();
	const sentences = normalized.match(/.*?[.!?](?=\s|$)|.+$/g) ?? [];
	let description = "";
	for (const sentence of sentences) {
		description = `${description} ${sentence.trim()}`.trim();
		if (description.length >= 60) break;
	}
	return description.slice(0, 260).trim();
}

async function fetchJson<T>(input: URL | string, shouldContinue?: () => Promise<boolean>): Promise<T> {
	const url = withMaxLag(input);
	let lastError: Error | null = null;
	const checkCancelled = async () => {
		if (shouldContinue && !(await shouldContinue())) throw new WikipediaScanCancelledError();
	};
	const retryPause = async (ms: number) => {
		for (let remaining = ms; remaining > 0; remaining -= 1000) {
			await checkCancelled();
			await sleep(Math.min(1000, remaining));
		}
	};
	for (let attempt = 0; attempt < MAX_REQUEST_ATTEMPTS; attempt += 1) {
		await checkCancelled();
		await acquireRequestSlot();
		let released = false;
		const release = () => {
			if (released) return;
			released = true;
			releaseRequestSlot();
		};
		try {
			await checkCancelled();
			const response = await fetch(url, {
				headers: { "user-agent": env.WIKIMEDIA_USER_AGENT, accept: "application/json" },
				signal: AbortSignal.timeout(20_000),
			});
			await checkCancelled();
			const retryableStatus = response.status === 429 || response.status === 503 || response.status === 502 || response.status === 504;
			if (!response.ok) {
				const error = new Error(`Wikimedia request failed (${response.status}) for ${String(url)}`);
				if (!retryableStatus || attempt >= MAX_REQUEST_ATTEMPTS - 1) throw error;
				lastError = error;
				const retry = retryAfterMs(response.headers.get("retry-after"));
				release();
				const fallback = Math.min(60_000, 5_000 * 2 ** attempt) + Math.floor(Math.random() * 400);
				await retryPause(retry ?? fallback);
				continue;
			}
			const payload = (await response.json()) as T & { error?: { code?: string; info?: string } };
			if (payload?.error?.code === "maxlag") {
				const error = new Error(`Wikimedia maxlag for ${String(url)}: ${payload.error.info ?? "server overloaded"}`);
				if (attempt >= MAX_REQUEST_ATTEMPTS - 1) throw error;
				lastError = error;
				const retry = retryAfterMs(response.headers.get("retry-after"));
				release();
				await retryPause(retry ?? Math.min(60_000, 5_000 * 2 ** attempt));
				continue;
			}
			return payload;
		} catch (error) {
			const normalized = error instanceof Error ? error : new Error(String(error));
			const transient = normalized.name === "TimeoutError" || normalized.name === "AbortError" || /fetch|network|socket/i.test(normalized.message);
			if (!transient || attempt >= MAX_REQUEST_ATTEMPTS - 1) throw normalized;
			lastError = normalized;
			release();
			await retryPause(Math.min(60_000, 5_000 * 2 ** attempt) + Math.floor(Math.random() * 400));
			continue;
		} finally {
			release();
		}
	}
	throw lastError ?? new Error(`Wikimedia request failed for ${String(url)}`);
}

export class WikipediaService {
	async search(query: string, limit = 12): Promise<SearchResult[]> {
		const url = new URL(MEDIAWIKI_API);
		url.search = new URLSearchParams({
			action: "query",
			format: "json",
			list: "search",
			srsearch: query,
			srnamespace: "0",
			srlimit: String(Math.min(50, limit)),
			utf8: "1",
		}).toString();
		const payload = await fetchJson<{ query?: { search?: SearchResult[] } }>(url);
		return payload.query?.search ?? [];
	}

	async catalogPage(
		continueFrom?: string,
		shouldContinue?: () => Promise<boolean>
	): Promise<{
		pages: CatalogPage[];
		rejected: number;
		rejectionReasons: Partial<Record<WikipediaRejectionReason, number>>;
		next?: string;
	}> {
		const checkCancelled = async () => {
			if (shouldContinue && !(await shouldContinue())) throw new WikipediaScanCancelledError();
		};
		await checkCancelled();
		const listParams: Record<string, string> = {
			action: "query",
			format: "json",
			list: "allpages",
			apnamespace: "0",
			apfilterredir: "nonredirects",
			apminsize: "500",
			aplimit: "max",
			utf8: "1",
		};
		if (continueFrom) listParams.apcontinue = continueFrom;

		const listUrl = new URL(MEDIAWIKI_API);
		listUrl.search = new URLSearchParams(listParams).toString();
		const listPayload = await fetchJson<{
			query?: { allpages?: Array<{ pageid: number; ns: number; title: string }> };
			continue?: { apcontinue?: string };
		}>(listUrl, shouldContinue);
		const listed = listPayload.query?.allpages ?? [];
		const rejectionReasons: Partial<Record<WikipediaRejectionReason, number>> = {};
		const reject = (reason: WikipediaRejectionReason, count = 1) => {
			rejectionReasons[reason] = (rejectionReasons[reason] ?? 0) + count;
		};

		// Fetch cheap metadata first. Image availability never decides whether
		// an article can enter the catalogue; its prose does.
		const preflightCandidates: any[] = [];
		let classified = 0;
		for (let offset = 0; offset < listed.length; offset += 50) {
			await checkCancelled();
			const batch = listed.slice(offset, offset + 50);
			if (!batch.length) continue;
			const preflightUrl = new URL(MEDIAWIKI_API);
			preflightUrl.search = new URLSearchParams({
				action: "query",
				format: "json",
				pageids: batch.map((page) => String(page.pageid)).join("|"),
				prop: "pageimages|info|pageprops",
				piprop: "thumbnail|original",
				pithumbsize: "1200",
				pilimit: "max",
				inprop: "url",
				ppprop: "disambiguation|wikibase_item",
				utf8: "1",
			}).toString();
			const payload = await fetchJson<{ query?: { pages?: Record<string, any> } }>(preflightUrl, shouldContinue);
			const pages = Object.values(payload.query?.pages ?? {});
			classified += pages.length;
			for (const page of pages) {
				const eligibility = evaluateWikipediaPreflight(page);
				if (!eligibility.eligible) {
					reject(eligibility.reason ?? "missing-page");
					continue;
				}
				preflightCandidates.push(page);
			}
		}
		if (classified < listed.length) reject("missing-page", listed.length - classified);

		// Fetch prose for every article that passed namespace/length/disambiguation checks.
		const enriched: any[] = [];
		for (let offset = 0; offset < preflightCandidates.length; offset += 20) {
			await checkCancelled();
			const batch = preflightCandidates.slice(offset, offset + 20);
			if (!batch.length) continue;
			const extractUrl = new URL(MEDIAWIKI_API);
			extractUrl.search = new URLSearchParams({
				action: "query",
				format: "json",
				pageids: batch.map((page) => String(page.pageid)).join("|"),
				prop: "extracts",
				exintro: "1",
				explaintext: "1",
				exchars: "900",
				exlimit: "max",
				utf8: "1",
			}).toString();
			const payload = await fetchJson<{ query?: { pages?: Record<string, any> } }>(extractUrl, shouldContinue);
			const extracts = new Map(Object.values(payload.query?.pages ?? {}).map((page: any) => [Number(page.pageid), page]));
			for (const page of batch) enriched.push({ ...page, ...(extracts.get(Number(page.pageid)) ?? {}) });
		}

		const pages: CatalogPage[] = [];
		await checkCancelled();
		for (const page of enriched) {
			const eligibility = evaluateWikipediaEligibility(page);
			if (!eligibility.eligible) {
				reject(eligibility.reason ?? "missing-page");
				continue;
			}
			const title = String(page.title);
			const extract = eligibility.extract ?? "";
			pages.push({
				pageid: Number(page.pageid),
				title,
				extract,
				imageUrl: eligibility.imageUrl ?? null,
				articleLength: Number(page.length ?? 0),
				url: page.fullurl ?? `https://fr.wikipedia.org/wiki/${encodeURIComponent(title.replaceAll(" ", "_"))}`,
				description: shortWikipediaDescription(extract),
			});
		}

		return {
			pages,
			rejected: listed.length - pages.length,
			rejectionReasons,
			...(listPayload.continue?.apcontinue ? { next: listPayload.continue.apcontinue } : {}),
		};
	}

	private async pageviews(title: string, days: number, shouldContinue?: () => Promise<boolean>): Promise<number[]> {
		const end = new Date();
		end.setUTCDate(end.getUTCDate() - 1);
		const start = new Date(end);
		start.setUTCDate(start.getUTCDate() - days + 1);
		const encoded = encodeURIComponent(title.replaceAll("/", "%2F"));
		const url = `${PAGEVIEWS_API}/${encoded}/daily/${ymd(start)}/${ymd(end)}`;
		const payload = await fetchJson<{ items?: Array<{ views: number }> }>(url, shouldContinue);
		return (payload.items ?? []).map((item) => item.views);
	}

	private async preflightDetails(title: string, shouldContinue?: () => Promise<boolean>) {
		const url = new URL(MEDIAWIKI_API);
		url.search = new URLSearchParams({
			action: "query",
			format: "json",
			prop: "extracts|pageimages|info|pageprops",
			titles: title,
			redirects: "1",
			exintro: "1",
			explaintext: "1",
			exchars: "900",
			piprop: "thumbnail|original",
			pithumbsize: "1200",
			inprop: "url",
			ppprop: "disambiguation|wikibase_item",
			utf8: "1",
		}).toString();
		const payload = await fetchJson<{ query?: { pages?: Record<string, any> } }>(url, shouldContinue);
		const page = Object.values(payload.query?.pages ?? {})[0] as any;
		if (!page || page.missing !== undefined) throw Object.assign(new Error("Wikipedia article not found"), { statusCode: 404 });
		return page;
	}

	private async enrichmentDetails(title: string, shouldContinue?: () => Promise<boolean>) {
		const url = new URL(MEDIAWIKI_API);
		url.search = new URLSearchParams({
			action: "query",
			format: "json",
			prop: "categories|langlinks|revisions",
			titles: title,
			redirects: "1",
			cllimit: "max",
			lllimit: "max",
			rvprop: "timestamp|content",
			rvslots: "main",
			rvlimit: "1",
			utf8: "1",
		}).toString();
		const payload = await fetchJson<{ query?: { pages?: Record<string, any> } }>(url, shouldContinue);
		return (Object.values(payload.query?.pages ?? {})[0] as any) ?? {};
	}

	private async firstRevisionTimestamp(title: string, shouldContinue?: () => Promise<boolean>): Promise<Date> {
		const url = new URL(MEDIAWIKI_API);
		url.search = new URLSearchParams({
			action: "query",
			format: "json",
			prop: "revisions",
			titles: title,
			rvprop: "timestamp",
			rvlimit: "1",
			rvdir: "newer",
			redirects: "1",
			utf8: "1",
		}).toString();
		const payload = await fetchJson<{ query?: { pages?: Record<string, { revisions?: Array<{ timestamp?: string }> }> } }>(url, shouldContinue);
		const page = Object.values(payload.query?.pages ?? {})[0];
		const timestamp = page?.revisions?.[0]?.timestamp;
		return timestamp ? new Date(timestamp) : new Date();
	}

	private async countBacklinks(title: string, cap = 5000, shouldContinue?: () => Promise<boolean>): Promise<number> {
		let total = 0;
		let blcontinue: string | undefined;
		do {
			const params: Record<string, string> = { action: "query", format: "json", list: "backlinks", bltitle: title, blnamespace: "0", bllimit: "max" };
			if (blcontinue) params.blcontinue = blcontinue;
			const url = new URL(MEDIAWIKI_API);
			url.search = new URLSearchParams(params).toString();
			const payload = await fetchJson<{ query?: { backlinks?: unknown[] }; continue?: { blcontinue?: string } }>(url, shouldContinue);
			total += payload.query?.backlinks?.length ?? 0;
			blcontinue = payload.continue?.blcontinue;
		} while (blcontinue && total < cap);
		return Math.min(total, cap);
	}

	private async wikidataSitelinks(wikidataId?: string, shouldContinue?: () => Promise<boolean>): Promise<number> {
		if (!wikidataId) return 0;
		const url = new URL(WIKIDATA_API);
		url.search = new URLSearchParams({ action: "wbgetentities", format: "json", ids: wikidataId, props: "sitelinks" }).toString();
		const payload = await fetchJson<{ entities?: Record<string, { sitelinks?: Record<string, unknown> }> }>(url, shouldContinue);
		return Object.keys(payload.entities?.[wikidataId]?.sitelinks ?? {}).length;
	}

	private async imageMetadata(filename?: string, shouldContinue?: () => Promise<boolean>): Promise<Record<string, unknown> | null> {
		if (!filename) return null;
		const url = new URL(MEDIAWIKI_API);
		url.search = new URLSearchParams({
			action: "query",
			format: "json",
			prop: "imageinfo",
			titles: `File:${filename}`,
			iiprop: "url|extmetadata",
			iiextmetadatafilter: "LicenseShortName|LicenseUrl|Artist|Credit|Copyrighted",
			utf8: "1",
		}).toString();
		const payload = await fetchJson<{ query?: { pages?: Record<string, any> } }>(url, shouldContinue);
		const page = Object.values(payload.query?.pages ?? {})[0] as any;
		const info = page?.imageinfo?.[0];
		if (!info) return null;
		const meta = info.extmetadata ?? {};
		const plain = (value: unknown) =>
			typeof value === "string"
				? value
						.replace(/<[^>]*>/g, " ")
						.replace(/\s+/g, " ")
						.trim()
				: null;
		return {
			fileName: filename,
			url: info.url ?? null,
			descriptionUrl: info.descriptionurl ?? null,
			license: plain(meta.LicenseShortName?.value),
			licenseUrl: meta.LicenseUrl?.value ?? null,
			artist: plain(meta.Artist?.value),
			credit: plain(meta.Credit?.value),
			copyrighted: meta.Copyrighted?.value === "True" ? true : meta.Copyrighted?.value === "False" ? false : null,
		};
	}

	async hydrate(title: string, shouldContinue?: () => Promise<boolean>) {
		const preflightPage = await this.preflightDetails(title, shouldContinue);
		if (shouldContinue && !(await shouldContinue())) throw new WikipediaScanCancelledError();
		const canonicalTitle = String(preflightPage.title);
		const eligibility = evaluateWikipediaEligibility(preflightPage);
		if (!eligibility.eligible) {
			const reason = eligibility.reason ?? "missing-page";
			const existing = await prisma.wikipediaArticle.findUnique({
				where: { pageId: BigInt(preflightPage.pageid) },
				select: { id: true },
			});
			if (existing) {
				const extract =
					String(preflightPage.extract ?? "")
						.replace(/\s+/g, " ")
						.trim() || null;
				const imageUrl = evaluateWikipediaPreflight(preflightPage).imageUrl ?? null;
				const deactivated = await prisma.$transaction(async (tx) => {
					await tx.wikipediaArticle.update({
						where: { id: existing.id },
						data: {
							title: canonicalTitle,
							normalizedTitle: canonicalTitle.toLocaleLowerCase("fr-FR"),
							description: extract ? shortWikipediaDescription(extract) : null,
							extract,
							imageUrl,
							articleLength: Number(preflightPage.length ?? 0),
							rawMetadata: { eligibility: { eligible: false, reason } },
							hydratedAt: new Date(),
							statsUpdatedAt: new Date(),
						},
					});
					const result = await tx.cardDefinition.updateMany({
						where: { wikipediaArticleId: existing.id },
						data: { active: false },
					});
					return result.count;
				});
				if (deactivated > 0) await invalidateLibraryCache();
			}
			return { status: "skipped" as const, reason, title: canonicalTitle };
		}

		if (shouldContinue && !(await shouldContinue())) throw new WikipediaScanCancelledError();

		const eligibleExtract = eligibility.extract ?? "";
		const eligibleImageUrl = eligibility.imageUrl ?? null;
		const enrichment = await this.enrichmentDetails(canonicalTitle, shouldContinue);
		const page = { ...preflightPage, ...enrichment, pageprops: { ...(preflightPage.pageprops ?? {}), ...(enrichment.pageprops ?? {}) } };
		const wikitext = String(page.revisions?.[0]?.slots?.main?.["*"] ?? page.revisions?.[0]?.slots?.main?.content ?? "");
		const categories = (page.categories ?? []).map((entry: { title: string }) => entry.title.replace(/^Catégorie:/, ""));
		const categoryText = categories.join(" ");
		const text = `${canonicalTitle} ${eligibleExtract} ${categoryText}`;

		const imageFileName = typeof preflightPage.pageimage === "string" ? preflightPage.pageimage : undefined;
		const [views365, incomingLinks, wikidataSitelinks, firstRevisionAt, imageMetadata] = await Promise.all([
			fallbackUnlessCancelled(this.pageviews(canonicalTitle, 365, shouldContinue), []),
			fallbackUnlessCancelled(this.countBacklinks(canonicalTitle, 5000, shouldContinue), 0),
			fallbackUnlessCancelled(this.wikidataSitelinks(page.pageprops?.wikibase_item, shouldContinue), 0),
			fallbackUnlessCancelled(this.firstRevisionTimestamp(canonicalTitle, shouldContinue), new Date()),
			fallbackUnlessCancelled(this.imageMetadata(imageFileName, shouldContinue), null),
		]);
		const views90 = views365.slice(-90);
		const ageDays = Math.max(0, Math.floor((Date.now() - firstRevisionAt.getTime()) / 86_400_000));
		const referenceCount = (wikitext.match(/<ref\b/gi) ?? []).length;
		const headingCount = (wikitext.match(/^==+[^=].*==+$/gm) ?? []).length;

		const franceRelevance = Math.max(
			keywordScore(text, ["france", "français", "française", "paris", "hexagone", "république française"]),
			normalize01(avg(views365), 30_000) * 0.65
		);
		const culturalSignal = keywordScore(text, [
			"culture",
			"art",
			"musique",
			"cinéma",
			"littérature",
			"culte",
			"patrimoine",
			"célèbre",
			"acteur",
			"actrice",
			"chanteur",
			"chanteuse",
			"artiste",
			"sportif",
			"sportive",
			"football",
			"télévision",
			"jeu vidéo",
		]);
		const historicalSignal = keywordScore(text, ["histoire", "historique", "siècle", "guerre", "empire", "révolution", "antiquité", "roi", "reine", "bataille"]);
		const internetSignal = keywordScore(text, ["internet", "web", "jeu vidéo", "logiciel", "réseau social", "mème", "informatique", "youtube", "streamer"]);
		const genericTitle = ["france", "football", "musique", "cinéma", "internet", "science", "histoire", "eau", "homme", "femme"].includes(
			canonicalTitle.toLocaleLowerCase("fr-FR")
		);
		const uniquenessSignal = Math.max(
			0,
			Math.min(
				1,
				0.18 +
					normalize01(categories.length, 30) * 0.3 +
					normalize01(referenceCount, 250) * 0.22 +
					normalize01(Number(page.length ?? 0), 100_000) * 0.18 +
					normalize01(wikidataSitelinks, 300) * 0.12 -
					(genericTitle ? 0.22 : 0)
			)
		);
		const qualitySignal = Math.min(
			1,
			normalize01(Number(page.length ?? 0), 100_000) * 0.3 +
				normalize01(referenceCount, 250) * 0.35 +
				normalize01(headingCount, 20) * 0.15 +
				normalize01(categories.length, 30) * 0.1 +
				normalize01(page.langlinks?.length ?? 0, 200) * 0.1
		);

		const signals: ArticleSignals = {
			avgDailyViews90d: avg(views90),
			avgDailyViews365d: avg(views365),
			viewsStdDev90d: stddev(views90),
			articleLength: Number(page.length ?? 0),
			languageCount: page.langlinks?.length ?? 0,
			incomingLinks,
			referenceCount,
			categoryCount: categories.length,
			ageDays,
			wikidataSitelinks,
			franceRelevance,
			culturalSignal,
			historicalSignal,
			internetSignal,
			uniquenessSignal,
			qualitySignal,
		};

		const articleType = classifyArticleType(canonicalTitle, eligibleExtract, categories, wikitext);
		const rarity = calculateRarity(signals);
		const stats = calculateCardStats(signals, rarity.rarity);
		const baseValue = BigInt(Math.max(25, Math.round(50 + rarity.rarityScore * 12_000 + stats.power * 0.65)));
		const liveRawMetadata = {
			source: "wikimedia-live",
			articleLicense: "CC BY-SA 4.0",
			imageMetadata,
			headingCount,
			pageviewsDays: views365.length,
			eligibility: { eligible: true },
		} as unknown as Prisma.InputJsonValue;
		if (shouldContinue && !(await shouldContinue())) throw new WikipediaScanCancelledError();

		const article = await prisma.wikipediaArticle.upsert({
			where: { pageId: BigInt(preflightPage.pageid) },
			create: {
				pageId: BigInt(preflightPage.pageid),
				title: canonicalTitle,
				normalizedTitle: canonicalTitle.toLocaleLowerCase("fr-FR"),
				description: shortWikipediaDescription(eligibleExtract),
				extract: eligibleExtract,
				url: page.fullurl ?? `https://fr.wikipedia.org/wiki/${encodeURIComponent(canonicalTitle.replaceAll(" ", "_"))}`,
				imageUrl: eligibleImageUrl,
				wikidataId: page.pageprops?.wikibase_item ?? null,
				articleType,
				articleLength: signals.articleLength,
				categories,
				tags: categories.slice(0, 12),
				avgDailyViews90d: signals.avgDailyViews90d,
				avgDailyViews365d: signals.avgDailyViews365d,
				viewsStdDev90d: signals.viewsStdDev90d,
				incomingLinks,
				referenceCount,
				languageCount: signals.languageCount,
				wikidataSitelinks,
				ageDays,
				franceRelevance,
				culturalSignal,
				historicalSignal,
				internetSignal,
				uniquenessSignal,
				qualitySignal,
				rawMetadata: liveRawMetadata,
				hydratedAt: new Date(),
				statsUpdatedAt: new Date(),
			},
			update: {
				title: canonicalTitle,
				normalizedTitle: canonicalTitle.toLocaleLowerCase("fr-FR"),
				description: shortWikipediaDescription(eligibleExtract),
				extract: eligibleExtract,
				url: page.fullurl,
				imageUrl: eligibleImageUrl,
				wikidataId: page.pageprops?.wikibase_item ?? null,
				articleType,
				articleLength: signals.articleLength,
				categories,
				tags: categories.slice(0, 12),
				avgDailyViews90d: signals.avgDailyViews90d,
				avgDailyViews365d: signals.avgDailyViews365d,
				viewsStdDev90d: signals.viewsStdDev90d,
				incomingLinks,
				referenceCount,
				languageCount: signals.languageCount,
				wikidataSitelinks,
				ageDays,
				franceRelevance,
				culturalSignal,
				historicalSignal,
				internetSignal,
				uniquenessSignal,
				qualitySignal,
				rawMetadata: liveRawMetadata,
				hydratedAt: new Date(),
				statsUpdatedAt: new Date(),
			},
		});

		const existingCard = await prisma.cardDefinition.findUnique({
			where: { wikipediaArticleId: article.id },
			select: { rarityOverride: true, attackOverride: true, defenseOverride: true, baseValueOverride: true },
		});
		const effectiveRarity = existingCard?.rarityOverride ?? rarity.rarity;
		const effectiveAttack = existingCard?.attackOverride ?? stats.attack;
		const effectiveDefense = existingCard?.defenseOverride ?? stats.defense;
		const effectivePower = Math.min(10_000, Math.round(effectiveAttack * 0.46 + effectiveDefense * 0.46 + (1 - Math.abs(effectiveAttack - effectiveDefense) / 10_000) * 800));
		const effectiveValue = existingCard?.baseValueOverride ?? baseValue;
		const card = await prisma.cardDefinition.upsert({
			where: { wikipediaArticleId: article.id },
			create: {
				wikipediaArticleId: article.id,
				rarity: rarity.rarity,
				rarityScore: rarity.rarityScore,
				rarityVersion: rarity.rarityVersion,
				rarityFactors: rarity.factors as unknown as Prisma.InputJsonValue,
				attack: stats.attack,
				defense: stats.defense,
				power: stats.power,
				statsVersion: CARD_STATS_ENGINE_VERSION,
				baseValue,
				marketValue: baseValue,
			},
			update: {
				rarity: effectiveRarity,
				rarityScore: rarity.rarityScore,
				rarityVersion: rarity.rarityVersion,
				rarityFactors: rarity.factors as unknown as Prisma.InputJsonValue,
				attack: effectiveAttack,
				defense: effectiveDefense,
				power: effectivePower,
				statsVersion: CARD_STATS_ENGINE_VERSION,
				baseValue: effectiveValue,
				marketValue: { set: effectiveValue },
			},
			include: { article: true },
		});
		await invalidateLibraryCache();
		return card;
	}
}

export const wikipediaService = new WikipediaService();
