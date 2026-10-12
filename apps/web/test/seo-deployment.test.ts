import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const indexUrl = new URL("../index.html", import.meta.url);
const routerUrl = new URL("../src/router.tsx", import.meta.url);
const seoUrl = new URL("../src/components/SeoManager.tsx", import.meta.url);
const landingUrl = new URL("../src/pages/LoginPage.tsx", import.meta.url);
const comparisonUrl = new URL("../wikimaster-vs-wikicard.html", import.meta.url);
const comparisonPageUrl = new URL("../src/pages/WikiMasterVsWikiCardPage.tsx", import.meta.url);
const viteUrl = new URL("../vite.config.ts", import.meta.url);
const nginxUrl = new URL("../../../infra/nginx/default.conf", import.meta.url);
const webDockerUrl = new URL("../Dockerfile", import.meta.url);
const apiDockerUrl = new URL("../../api/Dockerfile", import.meta.url);
const composeUrl = new URL("../../../docker-compose.yml", import.meta.url);

test("base HTML exposes descriptive search and social metadata", async () => {
	const html = await readFile(indexUrl, "utf8");
	assert.match(html, /<html lang="fr-FR">/);
	assert.match(html, /Jeu de cartes à collectionner inspiré de Wikipédia/);
	assert.match(html, /name="description"/);
	assert.match(html, /name="robots" content="index, follow, max-image-preview:large/);
	assert.match(html, /property="og:title"/);
	assert.match(html, /name="twitter:card"/);
	assert.match(html, /manifest\.webmanifest/);
	assert.match(html, /analytics\.alexis\.qzz\.io\/api\/script\.js\?siteId=122e015bb05a/);
	assert.match(html, /script[^>]+defer/);
});

test("public landing is the root while private game routes live outside the indexable home", async () => {
	const router = await readFile(routerUrl, "utf8");
	assert.match(router, /path: "\/"[\s\S]*?component: LoginPage[\s\S]*?redirectAuthenticatedSession/);
	assert.match(router, /path: "\/play", component: HomePage/);
	assert.match(router, /SeoManager/);
	assert.match(router, /path: "\/login"[\s\S]*?redirectAuthenticatedSession\(context\)[\s\S]*?redirect\(\{ to: "\/" \}\)/);
});

test("route SEO manager sets canonical, crawl directives and structured data", async () => {
	const seo = await readFile(seoUrl, "utf8");
	assert.match(seo, /link\[rel="\$\{rel\}"\]/);
	assert.match(seo, /"@type": "WebSite"/);
	assert.match(seo, /"@type": "VideoGame"/);
	assert.match(seo, /noindex, nofollow, noarchive/);
	assert.match(seo, /max-image-preview:large/);
	assert.match(seo, /VITE_SITE_URL/);
});

test("landing contains useful semantic content instead of metadata-only SEO", async () => {
	const landing = await readFile(landingUrl, "utf8");
	assert.match(landing, /<h1 id="landing-title">/);
	assert.match(landing, /wikicard-explained-title/);
	assert.match(landing, /Des cartes inspirées de Wikipédia/);
	assert.match(landing, /Un TCG jouable dans le navigateur/);
	assert.match(landing, /projet indépendant/);
});

test("WikiMaster comparison has crawlable copy, canonical metadata and a public route", async () => {
	const [html, page, router, seo, nginx, vite] = await Promise.all([
		readFile(comparisonUrl, "utf8"),
		readFile(comparisonPageUrl, "utf8"),
		readFile(routerUrl, "utf8"),
		readFile(seoUrl, "utf8"),
		readFile(nginxUrl, "utf8"),
		readFile(viteUrl, "utf8"),
	]);
	assert.match(html, /Alternative à WikiMaster/);
	assert.match(html, /wiki-masters\.com/);
	assert.match(html, /rel="canonical" href="%VITE_SITE_URL%\/alternative-wikimaster"/);
	assert.match(html, /FAQPage/);
	assert.match(html, /Quelle alternative à WikiMaster existe en 2026/);
	assert.match(html, /alternative gratuite à WikiMaster/);
	assert.match(html, /Pas d’achat|ne vend pas de cartes/);
	assert.match(page, /Pourquoi essayer WikiCard comme alternative à WikiMaster/);
	assert.match(page, /Une alternative à WikiMasters/);
	assert.match(router, /path: "\/alternative-wikimaster"/);
	assert.match(seo, /Alternative à WikiMaster : WikiCard face à WikiMasters/);
	assert.match(nginx, /alternative-wikimaster/);
	assert.match(nginx, /return 301 \/alternative-wikimaster/);
	assert.match(nginx, /<priority>0\.9<\/priority>/);
	assert.match(vite, /wikimasterComparison/);
});

test("nginx publishes stable liveness, deep readiness and crawler controls", async () => {
	const nginx = await readFile(nginxUrl, "utf8");
	assert.match(nginx, /location = \/healthz[\s\S]*?return 200/);
	assert.match(nginx, /location = \/readyz[\s\S]*?proxy_pass http:\/\/wikicard_api\/ready/);
	assert.match(nginx, /location = \/robots\.txt/);
	assert.match(nginx, /location = \/sitemap\.xml/);
	assert.match(nginx, /X-Robots-Tag \$wikicard_robots/);
	assert.match(nginx, /wikicard_canonical_link/);
	assert.match(nginx, /error_page 404 \/404\.html/);
	assert.match(nginx, /max-age=31536000, immutable/);
});

test("nginx enforces HSTS only for requests originally received over HTTPS", async () => {
	const nginx = await readFile(nginxUrl, "utf8");
	assert.match(nginx, /map \$external_scheme \$wikicard_hsts[\s\S]*?https "max-age=31536000; includeSubDomains"/);
	assert.match(nginx, /add_header Strict-Transport-Security \$wikicard_hsts always/);
});

test("containers and compose expose healthchecks usable by Coolify", async () => {
	const [webDocker, apiDocker, compose] = await Promise.all([
		readFile(webDockerUrl, "utf8"),
		readFile(apiDockerUrl, "utf8"),
		readFile(composeUrl, "utf8"),
	]);
	assert.match(webDocker, /HEALTHCHECK[\s\S]*?\/healthz/);
	assert.match(apiDocker, /HEALTHCHECK[\s\S]*?\/ready/);
	assert.match(compose, /web:[\s\S]*?healthcheck:[\s\S]*?127\.0\.0\.1\/healthz/);
	assert.match(compose, /VITE_SITE_URL/);
});
