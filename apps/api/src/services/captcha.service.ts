import { randomUUID } from "node:crypto";
import svgCaptcha from "svg-captcha";
import { redis } from "../lib/redis.js";
import { env } from "../lib/config.js";
import { hashToken } from "../lib/security.js";

export type CaptchaPurpose = "login" | "register";

const CAPTCHA_TTL_SECONDS = 5 * 60;
const CAPTCHA_MIN_SOLVE_MS = 650;
const captchaKey = (id: string) => `wikicard:captcha:${id}`;

function normalizeAnswer(answer: string): string {
	return answer.trim().toLocaleLowerCase("fr-FR");
}

export async function createCaptchaChallenge(purpose: CaptchaPurpose) {
	const captcha = svgCaptcha.create({
		size: 5,
		noise: 3,
		color: true,
		background: "#10231f",
		ignoreChars: "0Oo1Il",
	});
	const id = randomUUID();
	await redis.setex(
		captchaKey(id),
		CAPTCHA_TTL_SECONDS,
		JSON.stringify({
			answerHash: hashToken(normalizeAnswer(captcha.text)),
			purpose,
			issuedAt: Date.now(),
		}),
	);
	return {
		id,
		svg: captcha.data,
		expiresInSeconds: CAPTCHA_TTL_SECONDS,
		...(env.NODE_ENV === "test" ? { debugAnswer: captcha.text } : {}),
	};
}

export async function verifyCaptchaChallenge(input: { id: string; answer: string; purpose: CaptchaPurpose }): Promise<void> {
	const raw = await redis.getdel(captchaKey(input.id));
	if (!raw) throw Object.assign(new Error("Le captcha a expiré. Rechargez-le puis réessayez."), { statusCode: 400 });

	let stored: { answerHash: string; purpose: CaptchaPurpose; issuedAt: number };
	try {
		stored = JSON.parse(raw) as typeof stored;
	} catch {
		throw Object.assign(new Error("Captcha invalide. Rechargez-le puis réessayez."), { statusCode: 400 });
	}

	if (stored.purpose !== input.purpose) throw Object.assign(new Error("Captcha invalide. Rechargez-le puis réessayez."), { statusCode: 400 });
	if (env.NODE_ENV !== "test" && Date.now() - stored.issuedAt < CAPTCHA_MIN_SOLVE_MS) {
		throw Object.assign(new Error("Validation trop rapide. Rechargez le captcha puis réessayez."), { statusCode: 400 });
	}
	if (hashToken(normalizeAnswer(input.answer)) !== stored.answerHash) {
		throw Object.assign(new Error("Le captcha est incorrect. Un nouveau captcha est nécessaire."), { statusCode: 400 });
	}
}
