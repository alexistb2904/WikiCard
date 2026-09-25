import "dotenv/config";
import { z } from "zod";

const optionalUrl = z.preprocess((value) => (value === "" ? undefined : value), z.string().url().optional());

const schema = z.object({
	NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
	PORT: z.coerce.number().int().positive().default(3001),
	WEB_ORIGIN: z.string().url().default("http://localhost:5173"),
	RESEND_API_KEY: z.string().optional().default(""),
	RESEND_PASSWORD_RESET_TEMPLATE_ID: z.string().optional().default(""),
	DATABASE_URL: z.string().min(1),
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
});

export const env = schema.parse(process.env);
export const isProduction = env.NODE_ENV === "production";
