import "dotenv/config";
import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(3001),
  WEB_ORIGIN: z.string().url().default("http://localhost:5173"),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),
  SESSION_COOKIE_NAME: z.string().default("wikicard_session"),
  REFRESH_COOKIE_NAME: z.string().default("wikicard_refresh"),
  SESSION_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  REFRESH_TTL_SECONDS: z.coerce.number().int().positive().default(2_592_000),
  WIKIMEDIA_USER_AGENT: z.string().min(8).default("WikiCard/0.2 (+https://github.com/alexistb2904/WikiCard)"),
});

export const env = schema.parse(process.env);
export const isProduction = env.NODE_ENV === "production";
