import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { getPublicDemoPack } from "../services/demo-pack.service.js";

const MAX_WIKIMEDIA_IMAGE_BYTES = 8 * 1024 * 1024;

function parseWikimediaImageUrl(value: string): URL {
	let url: URL;
	try {
		url = new URL(value);
	} catch {
		throw Object.assign(new Error("Invalid Wikimedia image URL"), { statusCode: 400 });
	}
	if (url.protocol !== "https:" || url.hostname !== "upload.wikimedia.org") {
		throw Object.assign(new Error("Unsupported Wikimedia image host"), { statusCode: 400 });
	}
	return url;
}

export async function publicRoutes(app: FastifyInstance) {
	app.get(
		"/public/demo-pack",
		{ config: { rateLimit: { max: 30, timeWindow: "1 minute" } } },
		async (request, reply) => {
			z.object({}).strict().parse(request.query ?? {});
			const payload = await getPublicDemoPack();
			reply.header("cache-control", "public, max-age=300, stale-while-revalidate=3300");
			reply.header("x-robots-tag", "noindex");
			return payload;
		},
	);

	app.get(
		"/public/wikipedia-image",
		{ config: { rateLimit: { max: 180, timeWindow: "1 minute" } } },
		async (request, reply) => {
			const { url: rawUrl } = z.object({ url: z.string().url().max(4096) }).parse(request.query);
			const url = parseWikimediaImageUrl(rawUrl);
			let upstream: Response;
			try {
				upstream = await fetch(url, {
					redirect: "error",
					signal: AbortSignal.timeout(8_000),
					headers: { "user-agent": "WikiCard/1.0 (Wikipedia artwork proxy)" },
				});
			} catch {
				throw Object.assign(new Error("Wikipedia image is temporarily unavailable"), { statusCode: 502 });
			}
			if (!upstream.ok) {
				throw Object.assign(new Error("Wikipedia image is temporarily unavailable"), { statusCode: 502 });
			}
			const contentType = upstream.headers.get("content-type")?.split(";")[0]?.trim() ?? "";
			if (!contentType.startsWith("image/")) {
				throw Object.assign(new Error("Unexpected Wikimedia response"), { statusCode: 502 });
			}
			const declaredLength = Number(upstream.headers.get("content-length") ?? 0);
			if (Number.isFinite(declaredLength) && declaredLength > MAX_WIKIMEDIA_IMAGE_BYTES) {
				throw Object.assign(new Error("Wikipedia image is too large"), { statusCode: 413 });
			}
			const body = Buffer.from(await upstream.arrayBuffer());
			if (body.byteLength > MAX_WIKIMEDIA_IMAGE_BYTES) {
				throw Object.assign(new Error("Wikipedia image is too large"), { statusCode: 413 });
			}
			reply.header("cache-control", "public, max-age=604800, stale-while-revalidate=86400");
			reply.header("cross-origin-resource-policy", "cross-origin");
			reply.header("x-content-type-options", "nosniff");
			reply.type(contentType);
			return reply.send(body);
		},
	);
}
