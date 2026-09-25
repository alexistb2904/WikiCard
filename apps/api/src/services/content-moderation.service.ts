const BLOCKED_TOKENS = new Set([
	"connard","connasse","encule","enculer","enculee","encules","pute","putain","salope","fdp","nique","niquer","ntm",
	"merde","bite","couille","couilles","pede","pedale","tapette",
	"fuck","fucker","fucking","shit","bitch","cunt","asshole","motherfucker",
	"nigger","nigga","faggot","chink","kike"
]);

const RESERVED_USERNAME_TOKENS = [
	"admin","administrator","administrateur","moderateur","moderator","modo","staff","support","official","officiel",
	"system","systeme","security","securite","root","owner","wikicard","wikicardteam","teamwikicard"
];

const TECHNICAL_KEYS = new Set([
	"password","currentPassword","newPassword","passwordHash","token","refreshToken","accessToken","captchaAnswer","website",
	"email","endpoint","p256dh","auth","avatarUrl","imageOverrideUrl","url","confirm","code","state","codeVerifier"
]);

function normalize(value: string): string {
	return value
		.normalize("NFKD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLocaleLowerCase("fr-FR")
		.replace(/[@4]/g, "a")
		.replace(/[3]/g, "e")
		.replace(/[1!|]/g, "i")
		.replace(/[0]/g, "o")
		.replace(/[5$]/g, "s")
		.replace(/[7]/g, "t");
}

function tokenise(value: string): string[] {
	return normalize(value)
		.split(/\s+/)
		.map((token) => token.replace(/[^a-z0-9]/g, "").replace(/(.)\1{2,}/g, "$1"))
		.filter(Boolean);
}

export function containsBlockedLanguage(value: string): boolean {
	return tokenise(value).some((token) => BLOCKED_TOKENS.has(token));
}

export function assertSafeFreeText(value: string): void {
	if (containsBlockedLanguage(value)) {
		throw Object.assign(new Error("Ce contenu ne respecte pas les règles de WikiCard."), { statusCode: 400 });
	}
}

export function isSafeUsername(username: string): boolean {
	const normalized = normalize(username);
	if (containsBlockedLanguage(username)) return false;
	const tokens = normalized
		.split(/[_\-\s]+/)
		.map((token) => token.replace(/[^a-z0-9]/g, ""))
		.filter(Boolean);
	return !tokens.some((token) =>
		RESERVED_USERNAME_TOKENS.some((reserved) => token === reserved || token.startsWith(reserved) || token.endsWith(reserved)),
	);
}

export function assertSafeUsername(username: string): void {
	if (!isSafeUsername(username)) {
		throw Object.assign(new Error("Ce pseudo n’est pas disponible."), { statusCode: 400 });
	}
}

function shouldSkipKey(key: string): boolean {
	if (TECHNICAL_KEYS.has(key)) return true;
	const lower = key.toLocaleLowerCase("en-US");
	return lower.endsWith("id") || lower.endsWith("ids") || lower.includes("password") || lower.includes("token");
}

function scan(value: unknown, key = ""): void {
	if (value === null || value === undefined) return;
	if (typeof value === "string") {
		if (shouldSkipKey(key)) return;
		if (key === "username") assertSafeUsername(value);
		else assertSafeFreeText(value);
		return;
	}
	if (Array.isArray(value)) {
		for (const item of value) scan(item, key);
		return;
	}
	if (typeof value === "object") {
		for (const [childKey, childValue] of Object.entries(value as Record<string, unknown>)) scan(childValue, childKey);
	}
}

export function validateUserGeneratedBody(url: string, body: unknown): void {
	if (!body) return;
	// Reports deliberately accept verbatim evidence, including abusive wording.
	if (url.startsWith("/reports") || url.startsWith("/admin/reports")) return;
	scan(body);
}
