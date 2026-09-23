import assert from "node:assert/strict";
import test from "node:test";
import { evaluateWikipediaEligibility } from "../src/services/wikipedia-eligibility.js";
import { WikipediaService } from "../src/services/wikipedia.service.js";

const validPage = {
  pageid: 42,
  ns: 0,
  title: "Ada Lovelace",
  extract: "Ada Lovelace est une pionnière de l'informatique britannique, connue pour ses travaux autour de la machine analytique de Charles Babbage.",
  length: 24_000,
  thumbnail: { source: "https://upload.wikimedia.org/ada.jpg" },
  pageprops: {},
};

test("eligibility accepts an illustrated encyclopedic article", () => {
  const result = evaluateWikipediaEligibility(validPage);
  assert.equal(result.eligible, true);
  assert.equal(result.imageUrl, validPage.thumbnail.source);
});

test("eligibility rejects a page without image", () => {
  const result = evaluateWikipediaEligibility({ ...validPage, thumbnail: undefined, original: undefined });
  assert.deepEqual(result, { eligible: false, reason: "missing-image" });
});

test("eligibility rejects blank and too-short extracts", () => {
  assert.equal(evaluateWikipediaEligibility({ ...validPage, extract: "   " }).reason, "empty-extract");
  assert.equal(evaluateWikipediaEligibility({ ...validPage, extract: "Trop court." }).reason, "empty-extract");
});

test("eligibility rejects disambiguation pages", () => {
  const result = evaluateWikipediaEligibility({ ...validPage, pageprops: { disambiguation: "" } });
  assert.deepEqual(result, { eligible: false, reason: "disambiguation" });
});

test("eligibility rejects placeholder/system artwork", () => {
  const result = evaluateWikipediaEligibility({ ...validPage, thumbnail: { source: "https://upload.wikimedia.org/Question_book-new.svg.png" } });
  assert.deepEqual(result, { eligible: false, reason: "placeholder-image" });
});

test("catalog scan filters invalid candidates and preserves gap continuation", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({
    continue: { gapcontinue: "Alan Turing", continue: "gapcontinue||" },
    query: {
      pages: {
        "42": validPage,
        "43": { ...validPage, pageid: 43, title: "Sans image", thumbnail: undefined, original: undefined },
        "44": { ...validPage, pageid: 44, title: "Homonymie", pageprops: { disambiguation: "" } },
      },
    },
  }), { status: 200, headers: { "content-type": "application/json" } });

  try {
    const service = new WikipediaService();
    const result = await service.catalogPage();
    assert.equal(result.pages.length, 1);
    assert.equal(result.pages[0]?.title, "Ada Lovelace");
    assert.equal(result.next, "Alan Turing");
    assert.equal(result.rejected, 2);
    assert.deepEqual(result.rejectionReasons, { "missing-image": 1, disambiguation: 1 });
  } finally {
    globalThis.fetch = originalFetch;
  }
});
