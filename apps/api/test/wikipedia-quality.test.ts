import assert from "node:assert/strict";
import test from "node:test";
import { evaluateWikipediaEligibility, evaluateWikipediaPreflight } from "../src/services/wikipedia-eligibility.js";
import { shortWikipediaDescription, WikipediaScanCancelledError, WikipediaService } from "../src/services/wikipedia.service.js";
import { prisma } from "../src/lib/prisma.js";
import { randomUUID } from "node:crypto";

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

test("eligibility accepts a described page without image", () => {
  const result = evaluateWikipediaEligibility({ ...validPage, thumbnail: undefined, original: undefined });
  assert.deepEqual(result, { eligible: true, extract: validPage.extract });
  assert.equal(evaluateWikipediaPreflight({ ...validPage, thumbnail: undefined }).eligible, true);
});

test("eligibility falls back to the original image when the thumbnail is unusable", () => {
  const result = evaluateWikipediaEligibility({
    ...validPage,
    thumbnail: { source: "" },
    original: { source: "https://upload.wikimedia.org/ada-original.jpg" },
  });
  assert.equal(result.eligible, true);
  assert.equal(result.imageUrl, "https://upload.wikimedia.org/ada-original.jpg");
});


test("eligibility rejects blank and too-short extracts", () => {
  assert.equal(evaluateWikipediaEligibility({ ...validPage, extract: "   " }).reason, "empty-extract");
  assert.equal(evaluateWikipediaEligibility({ ...validPage, extract: "Trop court." }).reason, "empty-extract");
});

test("eligibility rejects disambiguation pages", () => {
  const result = evaluateWikipediaEligibility({ ...validPage, pageprops: { disambiguation: "" } });
  assert.deepEqual(result, { eligible: false, reason: "disambiguation" });
});

test("eligibility ignores placeholder/system artwork", () => {
  const result = evaluateWikipediaEligibility({ ...validPage, thumbnail: { source: "https://upload.wikimedia.org/Question_book-new.svg.png" } });
  assert.deepEqual(result, { eligible: true, extract: validPage.extract });
});

test("malformed image paths do not block an otherwise described article", () => {
  assert.deepEqual(
    evaluateWikipediaEligibility({ ...validPage, thumbnail: { source: "https://upload.wikimedia.org/%ZZ" } }),
    { eligible: true, extract: validPage.extract },
  );
});

test("short descriptions keep enough context after an abbreviation", () => {
  const extract = "Dr. Marie Curie est une physicienne et chimiste reconnue pour ses recherches sur la radioactivité. Elle a reçu deux prix Nobel.";
  assert.equal(shortWikipediaDescription(extract), "Dr. Marie Curie est une physicienne et chimiste reconnue pour ses recherches sur la radioactivité.");
});

test("catalog scan reads descriptions for pages without images and preserves continuation", async () => {
  const originalFetch = globalThis.fetch;
  const requests: URL[] = [];
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    requests.push(url);
    if (url.searchParams.get("list") === "allpages") {
      assert.equal(url.searchParams.get("apminsize"), "500");
      return new Response(JSON.stringify({
        continue: { apcontinue: "Alan Turing", continue: "-||" },
        query: {
          allpages: [
            { pageid: 42, ns: 0, title: "Ada Lovelace" },
            { pageid: 43, ns: 0, title: "Sans image" },
            { pageid: 44, ns: 0, title: "Homonymie" },
          ],
        },
      }), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (url.searchParams.get("prop") === "pageimages|info|pageprops") {
      assert.equal(url.searchParams.get("pilimit"), "max");
      return new Response(JSON.stringify({
        query: {
          pages: {
            "42": validPage,
            "43": { ...validPage, pageid: 43, title: "Sans image", thumbnail: undefined, original: undefined },
            "44": { ...validPage, pageid: 44, title: "Homonymie", pageprops: { disambiguation: "" } },
          },
        },
      }), { status: 200, headers: { "content-type": "application/json" } });
    }
    assert.equal(url.searchParams.get("prop"), "extracts");
    assert.equal(url.searchParams.get("pageids"), "42|43", "all content candidates should reach TextExtracts");
    assert.equal(url.searchParams.get("exlimit"), "max");
    return new Response(JSON.stringify({
      query: { pages: { "42": { pageid: 42, title: "Ada Lovelace", extract: validPage.extract }, "43": { pageid: 43, title: "Sans image", extract: "Cette page décrit un sujet de façon suffisamment claire pour devenir une carte WikiCard, même lorsqu'aucune image n'est disponible." } } },
    }), { status: 200, headers: { "content-type": "application/json" } });
  };

  try {
    const service = new WikipediaService();
    const result = await service.catalogPage();
    assert.equal(requests.length, 3);
    assert.equal(result.pages.length, 2);
    assert.equal(result.pages[0]?.title, "Ada Lovelace");
    assert.equal(result.pages[1]?.imageUrl, null);
    assert.equal(result.next, "Alan Turing");
    assert.equal(result.rejected, 1);
    assert.deepEqual(result.rejectionReasons, { disambiguation: 1 });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("catalog scan stops before enrichment when cancellation is requested", async () => {
  const originalFetch = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = async () => {
    requests += 1;
    return new Response(JSON.stringify({ query: { allpages: [{ pageid: 42, ns: 0, title: "Ada Lovelace" }] } }), { status: 200 });
  };
  try {
    let checks = 0;
    await assert.rejects(
      new WikipediaService().catalogPage(undefined, async () => ++checks <= 3),
      WikipediaScanCancelledError,
    );
    assert.equal(requests, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("Wikimedia 429 responses honor retry handling instead of failing the job immediately", async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    if (calls === 1) {
      return new Response(JSON.stringify({ error: "rate limited" }), {
        status: 429,
        headers: { "content-type": "application/json", "retry-after": "0" },
      });
    }
    return new Response(JSON.stringify({ query: { search: [{ pageid: 42, title: "Ada Lovelace", snippet: "Ada" }] } }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };
  try {
    const results = await new WikipediaService().search("Ada");
    assert.equal(calls, 2);
    assert.equal(results[0]?.title, "Ada Lovelace");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

function wikipediaDetailsResponse(page: Record<string, unknown>) {
  return new Response(JSON.stringify({ query: { pages: { [String(page.pageid ?? 1)]: page } } }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

test("hydrate skips articles without descriptions before expensive Wikimedia enrichment calls", async () => {
  const suffix = randomUUID().slice(0, 8);
  const pageid = Number(BigInt(Date.now()) % 2_000_000_000n) + Math.floor(Math.random() * 1000);
  const title = `Invalid no description ${suffix}`;
  const originalFetch = globalThis.fetch;
  const requests: string[] = [];
  globalThis.fetch = async (input) => {
    const url = String(input);
    requests.push(url);
    if (url.includes("prop=extracts%7Cpageimages")) {
      return wikipediaDetailsResponse({
        pageid,
        ns: 0,
        title,
        extract: "",
        length: 12_000,
        fullurl: `https://fr.wikipedia.org/wiki/${suffix}`,
        pageprops: {},
        revisions: [{ slots: { main: { "*": "== Biographie ==\n<ref>source</ref>" } } }],
      });
    }
    return new Response(JSON.stringify({ query: { pages: {} }, items: [] }), { status: 200, headers: { "content-type": "application/json" } });
  };

  try {
    const result = await new WikipediaService().hydrate(title) as any;
    assert.equal(result.status, "skipped");
    assert.equal(result.reason, "empty-extract");
    assert.equal(requests.length, 1, "invalid content should stop before pageviews/backlinks/revision-age enrichment");
    assert.equal(await prisma.wikipediaArticle.count({ where: { pageId: BigInt(pageid) } }), 0);
  } finally {
    globalThis.fetch = originalFetch;
    const article = await prisma.wikipediaArticle.findUnique({ where: { pageId: BigInt(pageid) } });
    if (article) {
      await prisma.cardDefinition.deleteMany({ where: { wikipediaArticleId: article.id } });
      await prisma.wikipediaArticle.delete({ where: { id: article.id } });
    }
  }
});

test("hydrate creates a playable card from a described article without an image", async () => {
  const suffix = randomUUID().slice(0, 8);
  const pageid = Number(BigInt(Date.now()) % 2_000_000_000n) + 100_000 + Math.floor(Math.random() * 1000);
  const title = `Described no image ${suffix}`;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.includes("prop=extracts%7Cpageimages")) {
      return wikipediaDetailsResponse({ pageid, ns: 0, title, extract: validPage.extract, length: 12_000, fullurl: `https://fr.wikipedia.org/wiki/${suffix}`, pageprops: {} });
    }
    return new Response(JSON.stringify({ query: { pages: {}, backlinks: [] }, items: [] }), { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    const card = await new WikipediaService().hydrate(title) as any;
    assert.equal(card.article.imageUrl, null);
    assert.ok(card.article.description);
    assert.equal(card.active, true);
  } finally {
    globalThis.fetch = originalFetch;
    const article = await prisma.wikipediaArticle.findUnique({ where: { pageId: BigInt(pageid) } });
    if (article) {
      await prisma.cardDefinition.deleteMany({ where: { wikipediaArticleId: article.id } });
      await prisma.wikipediaArticle.delete({ where: { id: article.id } });
    }
  }
});

test("hydrate deactivates a legacy card when its description disappears", async () => {
  const suffix = randomUUID().slice(0, 8);
  const pageid = Number(BigInt(Date.now()) % 2_000_000_000n) + 50_000 + Math.floor(Math.random() * 1000);
  const title = `Legacy invalid ${suffix}`;
  const article = await prisma.wikipediaArticle.create({
    data: {
      pageId: BigInt(pageid),
      title,
      normalizedTitle: title.toLocaleLowerCase("fr-FR"),
      url: `https://fr.wikipedia.org/wiki/${suffix}`,
      imageUrl: "https://upload.wikimedia.org/legacy.jpg",
      extract: validPage.extract,
      hydratedAt: new Date(),
      statsUpdatedAt: new Date(),
    },
  });
  const card = await prisma.cardDefinition.create({
    data: {
      wikipediaArticleId: article.id,
      rarity: "BASIC",
      rarityScore: .1,
      rarityVersion: "test",
      rarityFactors: {},
      attack: 1000,
      defense: 1000,
      power: 1000,
      statsVersion: "test",
      baseValue: 100n,
      marketValue: 100n,
      active: true,
    },
  });

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.includes("prop=extracts%7Cpageimages")) {
      return wikipediaDetailsResponse({
        pageid,
        ns: 0,
        title,
        extract: "",
        length: 12_000,
        fullurl: article.url,
        pageprops: {},
        revisions: [{ slots: { main: { "*": "== Texte ==" } } }],
      });
    }
    return new Response(JSON.stringify({ query: { pages: {} }, items: [] }), { status: 200, headers: { "content-type": "application/json" } });
  };

  try {
    const service = new WikipediaService();
    const first = await service.hydrate(title) as any;
    assert.equal(first.status, "skipped");
    assert.equal(first.reason, "empty-extract");
    assert.equal((await prisma.cardDefinition.findUniqueOrThrow({ where: { id: card.id } })).active, false);

    const second = await service.hydrate(title) as any;
    assert.equal(second.status, "skipped");
    assert.equal((await prisma.cardDefinition.findUniqueOrThrow({ where: { id: card.id } })).active, false);
  } finally {
    globalThis.fetch = originalFetch;
    await prisma.cardDefinition.delete({ where: { id: card.id } }).catch(() => undefined);
    await prisma.wikipediaArticle.delete({ where: { id: article.id } }).catch(() => undefined);
  }
});


test("hydrate deactivates an image-overridden card when its description disappears", async () => {
  const suffix = randomUUID().slice(0, 8);
  const pageid = Number(BigInt(Date.now()) % 2_000_000_000n) + 80_000 + Math.floor(Math.random() * 1000);
  const title = `Legacy override ${suffix}`;
  const article = await prisma.wikipediaArticle.create({
    data: {
      pageId: BigInt(pageid),
      title,
      normalizedTitle: title.toLocaleLowerCase("fr-FR"),
      url: `https://fr.wikipedia.org/wiki/${suffix}`,
      imageUrl: null,
      extract: validPage.extract,
      articleLength: 12_000,
      hydratedAt: new Date(),
      statsUpdatedAt: new Date(),
    },
  });
  const card = await prisma.cardDefinition.create({
    data: {
      wikipediaArticleId: article.id,
      rarity: "BASIC",
      rarityScore: .1,
      rarityVersion: "test",
      rarityFactors: {},
      attack: 1000,
      defense: 1000,
      power: 1000,
      statsVersion: "test",
      baseValue: 100n,
      marketValue: 100n,
      active: true,
      imageOverrideUrl: "https://cdn.example.com/override.jpg",
    },
  });

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.includes("prop=extracts%7Cpageimages")) {
      return wikipediaDetailsResponse({
        pageid,
        ns: 0,
        title,
        extract: "",
        length: 12_000,
        fullurl: article.url,
        pageprops: {},
        revisions: [{ slots: { main: { "*": "== Texte ==" } } }],
      });
    }
    return new Response(JSON.stringify({ query: { pages: {} }, items: [] }), { status: 200, headers: { "content-type": "application/json" } });
  };

  try {
    const result = await new WikipediaService().hydrate(title) as any;
    assert.equal(result.status, "skipped");
    assert.equal(result.reason, "empty-extract");
    assert.equal((await prisma.cardDefinition.findUniqueOrThrow({ where: { id: card.id } })).active, false);
  } finally {
    globalThis.fetch = originalFetch;
    await prisma.cardDefinition.delete({ where: { id: card.id } }).catch(() => undefined);
    await prisma.wikipediaArticle.delete({ where: { id: article.id } }).catch(() => undefined);
  }
});
