import "dotenv/config";
import { z } from "zod";

const optionalUrl = z.preprocess((value) => (value === "" ? undefined : value), z.string().url().optional());
const optionalUrlList = z.preprocess(
	(value) => {
		if (typeof value !== "string" || value.trim() === "") return undefined;
		return value
			.split(",")
			.map((origin) => origin.trim())
			.filter(Boolean);
	},
	z.array(z.string().url()).min(1).optional()
);

const schema = z.object({
	NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
	PORT: z.coerce.number().int().positive().default(3001),
	WEB_ORIGIN: z.string().url().default("http://localhost:5173"),
	WEB_ORIGINS: optionalUrlList,
	RESEND_API_KEY: z.string().optional().default(""),
	RESEND_PASSWORD_RESET_TEMPLATE_ID: z.string().optional().default(""),
	DATABASE_URL: z.string().min(1),
	DATABASE_POOL_MAX: z.coerce.number().int().min(2).max(100).default(10),
	DATABASE_POOL_TIMEOUT_MS: z.coerce.number().int().min(500).max(60_000).default(5_000),
	DATABASE_POOL_IDLE_MS: z.coerce.number().int().min(1_000).max(300_000).default(30_000),
	REDIS_URL: z.string().min(1),
	SESSION_COOKIE_NAME: z.string().default("wikicard_session"),
	REFRESH_COOKIE_NAME: z.string().default("wikicard_refresh"),
	ACCESS_TTL_SECONDS: z.coerce.number().int().positive().default(14_400),
	STANDARD_SESSION_TTL_SECONDS: z.coerce.number().int().positive().default(36_000),
	REFRESH_TTL_SECONDS: z.coerce.number().int().positive().default(2_592_000),
	OAUTH_CALLBACK_ORIGIN: optionalUrl,
	GOOGLE_CLIENT_ID: z.string().optional().default(""),
	GOOGLE_CLIENT_SECRET: z.string().optional().default(""),
	DISCORD_CLIENT_ID: z.string().optional().default(""),
	DISCORD_CLIENT_SECRET: z.string().optional().default(""),
	WIKIMEDIA_USER_AGENT: z.string().min(8).default("WikiCard/0.2 (+https://github.com/alexistb2904/WikiCard)"),
	COLLECTION_EXPORT_ISSUER: optionalUrl,
	COLLECTION_EXPORT_PRIVATE_KEY_BASE64: z.string().optional().default(""),
	COLLECTION_IMPORT_TRUSTED_ISSUERS: optionalUrlList,
	COLLECTION_TRANSFER_TRUSTED_CLIENTS: optionalUrlList,
	COLLECTION_CERTIFIED_PARTNERS: optionalUrlList,
});

const parsedEnv = schema.parse(process.env);
const canonicalWebOrigin = new URL(parsedEnv.WEB_ORIGIN).origin;
const allowedWebOrigins = [
	...new Set([canonicalWebOrigin, ...(parsedEnv.WEB_ORIGINS ?? []).map((origin) => new URL(origin).origin)]),
];
const callbackOrigin = new URL(parsedEnv.OAUTH_CALLBACK_ORIGIN ?? canonicalWebOrigin).origin;
const defaultCollectionExportIssuer =
	callbackOrigin === canonicalWebOrigin ? `${callbackOrigin}/api` : callbackOrigin;
const collectionExportIssuer = (parsedEnv.COLLECTION_EXPORT_ISSUER ?? defaultCollectionExportIssuer).replace(/\/+$/, "");
const collectionImportTrustedIssuers = (parsedEnv.COLLECTION_IMPORT_TRUSTED_ISSUERS ?? []).map((issuer) => issuer.replace(/\/+$/, ""));
const collectionTransferTrustedClients = (parsedEnv.COLLECTION_TRANSFER_TRUSTED_CLIENTS ?? []).map((client) => client.replace(/\/+$/, ""));
const collectionCertifiedPartners = (parsedEnv.COLLECTION_CERTIFIED_PARTNERS ?? []).map((partner) => partner.replace(/\/+$/, ""));
const trustedProtocolPartners = new Set([...collectionImportTrustedIssuers, ...collectionTransferTrustedClients]);
for (const partner of collectionCertifiedPartners) {
	if (!trustedProtocolPartners.has(partner)) {
		throw new Error(`COLLECTION_CERTIFIED_PARTNERS contains an untrusted partner: ${partner}`);
	}
}

export const env = {
	...parsedEnv,
	WEB_ORIGIN: canonicalWebOrigin,
	WEB_ORIGINS: allowedWebOrigins,
	COLLECTION_EXPORT_ISSUER: collectionExportIssuer,
	COLLECTION_IMPORT_TRUSTED_ISSUERS: collectionImportTrustedIssuers,
	COLLECTION_TRANSFER_TRUSTED_CLIENTS: collectionTransferTrustedClients,
	COLLECTION_CERTIFIED_PARTNERS: collectionCertifiedPartners,
};
export const isProduction = env.NODE_ENV === "production";

export function resolveWebOrigin(origin: string | undefined): string {
	if (!origin) return env.WEB_ORIGIN;
	try {
		const normalized = new URL(origin).origin;
		return env.WEB_ORIGINS.includes(normalized) ? normalized : env.WEB_ORIGIN;
	} catch {
		return env.WEB_ORIGIN;
	}
}
