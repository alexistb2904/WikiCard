export type WikipediaRejectionReason =
  | "missing-page"
  | "disambiguation"
  | "empty-extract"
  | "article-too-short"
  | "missing-image"
  | "placeholder-image";

export interface WikipediaCandidate {
  pageid?: number;
  ns?: number;
  title?: string;
  extract?: string;
  length?: number;
  thumbnail?: { source?: string };
  original?: { source?: string };
  pageprops?: Record<string, unknown>;
}

export interface WikipediaEligibility {
  eligible: boolean;
  reason?: WikipediaRejectionReason;
  imageUrl?: string;
  extract?: string;
}

export const WIKIPEDIA_PLACEHOLDER_IMAGE_TOKENS = [
  "question_book",
  "no_image",
  "replace_this_image",
  "wikimedia-logo",
  "commons-logo",
  "wiki_letter",
  "disambig",
];

function normalizedExtract(value: unknown): string {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function usableImageUrl(value: unknown): URL | null {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url : null;
  } catch {
    return null;
  }
}

export function evaluateWikipediaPreflight(page: WikipediaCandidate): WikipediaEligibility {
  const title = String(page.title ?? "").trim();
  if (!Number.isFinite(page.pageid) || Number(page.pageid) <= 0 || !title || (page.ns !== undefined && page.ns !== 0)) {
    return { eligible: false, reason: "missing-page" };
  }
  if (page.pageprops && Object.prototype.hasOwnProperty.call(page.pageprops, "disambiguation")) {
    return { eligible: false, reason: "disambiguation" };
  }
  if (page.length !== undefined && (!Number.isFinite(page.length) || Number(page.length) < 500)) {
    return { eligible: false, reason: "article-too-short" };
  }
  const imageCandidates = [page.thumbnail?.source, page.original?.source]
    .map(usableImageUrl)
    .filter((image): image is URL => image !== null);
  if (!imageCandidates.length) return { eligible: false, reason: "missing-image" };
  const image = imageCandidates.find((candidate) => {
    const imageKey = decodeURIComponent(candidate.pathname).toLocaleLowerCase("en-US");
    return !WIKIPEDIA_PLACEHOLDER_IMAGE_TOKENS.some((token) => imageKey.includes(token));
  });
  if (!image) return { eligible: false, reason: "placeholder-image" };
  return { eligible: true, imageUrl: image.toString() };
}

export function evaluateWikipediaEligibility(page: WikipediaCandidate): WikipediaEligibility {
  const title = String(page.title ?? "").trim();
  if (!Number.isFinite(page.pageid) || Number(page.pageid) <= 0 || !title || (page.ns !== undefined && page.ns !== 0)) {
    return { eligible: false, reason: "missing-page" };
  }

  if (page.pageprops && Object.prototype.hasOwnProperty.call(page.pageprops, "disambiguation")) {
    return { eligible: false, reason: "disambiguation" };
  }

  const extract = normalizedExtract(page.extract);
  if (extract.length < 80) return { eligible: false, reason: "empty-extract" };

  if (page.length !== undefined && (!Number.isFinite(page.length) || Number(page.length) < 500)) {
    return { eligible: false, reason: "article-too-short" };
  }

  const imageCandidates = [page.thumbnail?.source, page.original?.source]
    .map(usableImageUrl)
    .filter((image): image is URL => image !== null);
  if (!imageCandidates.length) return { eligible: false, reason: "missing-image" };

  const image = imageCandidates.find((candidate) => {
    const imageKey = decodeURIComponent(candidate.pathname).toLocaleLowerCase("en-US");
    return !WIKIPEDIA_PLACEHOLDER_IMAGE_TOKENS.some((token) => imageKey.includes(token));
  });
  if (!image) return { eligible: false, reason: "placeholder-image" };

  return { eligible: true, imageUrl: image.toString(), extract };
}
