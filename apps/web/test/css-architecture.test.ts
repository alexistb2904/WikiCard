import assert from "node:assert/strict";
import { access, readFile, readdir } from "node:fs/promises";
import test from "node:test";

const srcUrl = new URL("../src/", import.meta.url);
const stylesUrl = new URL("../src/styles/", import.meta.url);
const mainUrl = new URL("../src/main.tsx", import.meta.url);

const expectedStyles = [
	"admin.css",
	"auth.css",
	"battle.css",
	"cards.css",
	"commerce.css",
	"core.css",
	"responsive.css",
	"shell.css",
	"social.css",
	"theme.css",
];

const legacyStyles = [
	"admin-cards.css",
	"admin-moderation.css",
	"admin-selects.css",
	"arcade.css",
	"atelier.css",
	"auth-landing.css",
	"battle-rework.css",
	"card-effects.css",
	"card-responsive.css",
	"casino.css",
	"compare.css",
	"direction.css",
	"experience.css",
	"interface-readability.css",
	"market-grid-fix.css",
	"market-sell-fix.css",
	"moderation.css",
	"navbar-fix.css",
	"pack-opening-image.css",
	"pwa-banner.css",
	"server-sale.css",
	"shop.css",
	"social-rework.css",
	"social.css",
	"styles.css",
];

test("CSS architecture is limited to purposeful consolidated stylesheets", async () => {
	const files = (await readdir(stylesUrl)).filter((name) => name.endsWith(".css")).sort();
	assert.deepEqual(files, expectedStyles);
	const main = await readFile(mainUrl, "utf8");
	for (const name of expectedStyles) {
		assert.match(main, new RegExp(`import "\\.\\/styles/${name.replace(".", "\\.")}";`));
	}
	assert.equal((main.match(/import "\.\/styles\/[^"]+\.css";/g) ?? []).length, expectedStyles.length);
});

test("all consolidated CSS files are comment-free and syntactically balanced", async () => {
	for (const name of expectedStyles) {
		const css = await readFile(new URL(name, stylesUrl), "utf8");
		assert.doesNotMatch(css, /\/\*[\s\S]*?\*\//, `${name} contains a CSS comment`);
		let depth = 0;
		let quote: "'" | '"' | null = null;
		let escaped = false;
		for (const char of css) {
			if (quote) {
				if (escaped) {
					escaped = false;
					continue;
				}
				if (char === "\\") {
					escaped = true;
					continue;
				}
				if (char === quote) quote = null;
				continue;
			}
			if (char === "'" || char === '"') {
				quote = char;
				continue;
			}
			if (char === "{") depth += 1;
			if (char === "}") depth -= 1;
			assert.ok(depth >= 0, `${name} closes more blocks than it opens`);
		}
		assert.equal(quote, null, `${name} has an unterminated string`);
		assert.equal(depth, 0, `${name} has unbalanced blocks`);
	}
});

test("legacy CSS entry points no longer exist", async () => {
	for (const name of legacyStyles) {
		await assert.rejects(access(new URL(name, srcUrl)));
	}
	await assert.rejects(access(new URL("pages/profile.css", srcUrl)));
});

test("external CSS imports are centralized in core.css", async () => {
	for (const name of expectedStyles) {
		const css = await readFile(new URL(name, stylesUrl), "utf8");
		const imports = css.match(/^\s*@import\s+.+;\s*$/gm) ?? [];
		if (name === "core.css") {
			assert.equal(imports.length, 1);
			assert.match(imports[0] ?? "", /tailwindcss/);
		} else {
			assert.equal(imports.length, 0, `${name} should not own global imports`);
		}
		assert.doesNotMatch(css, /fonts\.googleapis\.com/, `${name} should use local fonts`);
	}
});
