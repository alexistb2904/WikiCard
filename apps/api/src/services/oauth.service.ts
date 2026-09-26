import { randomUUID } from "node:crypto";
import { env } from "../lib/config.js";
import { prisma } from "../lib/prisma.js";
import { secureToken } from "../lib/security.js";
import { isSafeUsername } from "./content-moderation.service.js";
import { withRegistrationCapacity } from "./registration-guard.service.js";
import { hashPassword } from "./auth.service.js";

export type OAuthProvider = "google" | "discord";
export type OAuthIntent = "login" | "register";

type ProviderConfig = {
	clientId: string;
	clientSecret: string;
	authorizationEndpoint: string;
	tokenEndpoint: string;
};

export type OAuthIdentity = {
	provider: OAuthProvider;
	providerAccountId: string;
	email: string;
	emailVerified: boolean;
	displayName: string;
	username: string;
	avatarUrl: string | null;
};

function providerConfig(provider: OAuthProvider): ProviderConfig {
	if (provider === "google") {
		return {
			clientId: env.GOOGLE_CLIENT_ID,
			clientSecret: env.GOOGLE_CLIENT_SECRET,
			authorizationEndpoint: "https://accounts.google.com/o/oauth2/v2/auth",
			tokenEndpoint: "https://oauth2.googleapis.com/token",
		};
	}
	return {
		clientId: env.DISCORD_CLIENT_ID,
		clientSecret: env.DISCORD_CLIENT_SECRET,
		authorizationEndpoint: "https://discord.com/oauth2/authorize",
		tokenEndpoint: "https://discord.com/api/oauth2/token",
	};
}

export function oauthProviderEnabled(provider: OAuthProvider): boolean {
	const config = providerConfig(provider);
	return Boolean(config.clientId && config.clientSecret);
}

export function oauthProviderStatus() {
	return {
		google: { enabled: oauthProviderEnabled("google") },
		discord: { enabled: oauthProviderEnabled("discord") },
	};
}

export function oauthRedirectUri(provider: OAuthProvider, webOrigin = env.WEB_ORIGIN): string {
	const normalizedWebOrigin = new URL(webOrigin).origin;
	const callbackOrigin = new URL(env.OAUTH_CALLBACK_ORIGIN || normalizedWebOrigin).origin;
	const apiPrefix = callbackOrigin === normalizedWebOrigin ? "/api" : "";
	return `${callbackOrigin}${apiPrefix}/auth/oauth/${provider}/callback`;
}

export function buildOAuthAuthorizationUrl(provider: OAuthProvider, state: string, codeChallenge: string, webOrigin = env.WEB_ORIGIN): string {
	const config = providerConfig(provider);
	const url = new URL(config.authorizationEndpoint);
	url.searchParams.set("client_id", config.clientId);
	url.searchParams.set("redirect_uri", oauthRedirectUri(provider, webOrigin));
	url.searchParams.set("response_type", "code");
	url.searchParams.set("state", state);
	url.searchParams.set("code_challenge", codeChallenge);
	url.searchParams.set("code_challenge_method", "S256");
	if (provider === "google") {
		url.searchParams.set("scope", "openid email profile");
		url.searchParams.set("prompt", "select_account");
	} else {
		url.searchParams.set("scope", "identify email");
		url.searchParams.set("prompt", "consent");
	}
	return url.toString();
}

async function exchangeToken(provider: OAuthProvider, code: string, codeVerifier: string, webOrigin = env.WEB_ORIGIN): Promise<string> {
	const config = providerConfig(provider);
	const body = new URLSearchParams({
		client_id: config.clientId,
		client_secret: config.clientSecret,
		grant_type: "authorization_code",
		code,
		redirect_uri: oauthRedirectUri(provider, webOrigin),
		code_verifier: codeVerifier,
	});
	const response = await fetch(config.tokenEndpoint, {
		method: "POST",
		headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
		body,
		signal: AbortSignal.timeout(10_000),
	});
	if (!response.ok) throw new Error(`OAuth token exchange failed (${response.status})`);
	const payload = (await response.json()) as { access_token?: string };
	if (!payload.access_token) throw new Error("OAuth provider did not return an access token");
	return payload.access_token;
}

export async function fetchOAuthIdentity(provider: OAuthProvider, code: string, codeVerifier: string, webOrigin = env.WEB_ORIGIN): Promise<OAuthIdentity> {
	const accessToken = await exchangeToken(provider, code, codeVerifier, webOrigin);
	if (provider === "google") {
		const response = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
			headers: { authorization: `Bearer ${accessToken}`, accept: "application/json" },
			signal: AbortSignal.timeout(10_000),
		});
		if (!response.ok) throw new Error(`Google userinfo failed (${response.status})`);
		const profile = (await response.json()) as {
			sub?: string;
			email?: string;
			email_verified?: boolean;
			name?: string;
			picture?: string;
		};
		if (!profile.sub || !profile.email) throw new Error("Google profile is missing required account data");
		return {
			provider,
			providerAccountId: profile.sub,
			email: profile.email.toLocaleLowerCase("fr-FR"),
			emailVerified: profile.email_verified === true,
			displayName: profile.name ?? profile.email,
			username: profile.name ?? profile.email.split("@")[0] ?? "wikicard",
			avatarUrl: profile.picture ?? null,
		};
	}

	const response = await fetch("https://discord.com/api/users/@me", {
		headers: { authorization: `Bearer ${accessToken}`, accept: "application/json" },
		signal: AbortSignal.timeout(10_000),
	});
	if (!response.ok) throw new Error(`Discord userinfo failed (${response.status})`);
	const profile = (await response.json()) as {
		id?: string;
		username?: string;
		global_name?: string | null;
		email?: string | null;
		verified?: boolean;
		avatar?: string | null;
	};
	if (!profile.id || !profile.email) throw new Error("Discord profile is missing a verified e-mail address");
	const avatarUrl = profile.avatar ? `https://cdn.discordapp.com/avatars/${profile.id}/${profile.avatar}.png?size=128` : null;
	return {
		provider,
		providerAccountId: profile.id,
		email: profile.email.toLocaleLowerCase("fr-FR"),
		emailVerified: profile.verified === true,
		displayName: profile.global_name ?? profile.username ?? profile.email,
		username: profile.global_name ?? profile.username ?? profile.email.split("@")[0] ?? "wikicard",
		avatarUrl,
	};
}

function usernameBase(identity: OAuthIdentity): string {
	const cleaned = identity.username
		.normalize("NFKC")
		.replace(/\s+/g, "_")
		.replace(/[^\p{L}\p{N}_-]/gu, "")
		.replace(/^[_-]+|[_-]+$/g, "")
		.slice(0, 20);
	return cleaned.length >= 3 ? cleaned : `player_${secureToken(4).slice(0, 6)}`;
}

async function availableUsername(identity: OAuthIdentity): Promise<string> {
	const base = usernameBase(identity);
	for (let index = 0; index < 12; index += 1) {
		const suffix = index === 0 ? "" : `_${secureToken(3).slice(0, 4)}`;
		const candidate = `${base.slice(0, 24 - suffix.length)}${suffix}`;
		const exists = await prisma.user.findFirst({
			where: { username: { equals: candidate, mode: "insensitive" } },
			select: { id: true },
		});
		if (!exists && isSafeUsername(candidate)) return candidate;
	}
	return `player_${randomUUID().replaceAll("-", "").slice(0, 12)}`;
}

export async function resolveOAuthUser(identity: OAuthIdentity, intent: OAuthIntent, ageConfirmed: boolean, registrationIpHash?: string) {
	if (!identity.emailVerified) throw Object.assign(new Error("oauth_email_unverified"), { statusCode: 400 });

	const linked = await prisma.oAuthAccount.findUnique({
		where: { provider_providerAccountId: { provider: identity.provider, providerAccountId: identity.providerAccountId } },
		include: { user: { select: { id: true, username: true, status: true } } },
	});
	if (linked) {
		if (linked.user.status !== "ACTIVE") throw Object.assign(new Error("oauth_account_unavailable"), { statusCode: 403 });
		return { id: linked.user.id, username: linked.user.username, created: false };
	}

	const existing = await prisma.user.findUnique({
		where: { email: identity.email },
		select: { id: true, username: true, status: true, avatarUrl: true },
	});
	if (existing) {
		if (existing.status !== "ACTIVE") throw Object.assign(new Error("oauth_account_unavailable"), { statusCode: 403 });
		const providerLink = await prisma.oAuthAccount.findUnique({
			where: { userId_provider: { userId: existing.id, provider: identity.provider } },
			select: { providerAccountId: true },
		});
		if (providerLink && providerLink.providerAccountId !== identity.providerAccountId) {
			throw Object.assign(new Error("oauth_provider_already_linked"), { statusCode: 409 });
		}
		await prisma.oAuthAccount.upsert({
			where: { provider_providerAccountId: { provider: identity.provider, providerAccountId: identity.providerAccountId } },
			create: { userId: existing.id, provider: identity.provider, providerAccountId: identity.providerAccountId, email: identity.email },
			update: { email: identity.email },
		});
		if (!existing.avatarUrl && identity.avatarUrl) {
			await prisma.user.update({ where: { id: existing.id }, data: { avatarUrl: identity.avatarUrl, emailVerifiedAt: new Date() } });
		}
		return { id: existing.id, username: existing.username, created: false };
	}

	if (intent !== "register") throw Object.assign(new Error("oauth_not_registered"), { statusCode: 404 });
	if (!ageConfirmed) throw Object.assign(new Error("oauth_age_required"), { statusCode: 400 });
	const username = await availableUsername(identity);
	const id = randomUUID();
	const passwordHash = await hashPassword(secureToken(48));
	const createUser = () =>
		prisma.user.create({
			data: {
				id,
				email: identity.email,
				username,
				passwordHash,
				passwordEnabled: false,
				registrationIpHash: registrationIpHash ?? null,
				avatarUrl: identity.avatarUrl,
				emailVerifiedAt: new Date(),
				oauthAccounts: {
					create: {
						provider: identity.provider,
						providerAccountId: identity.providerAccountId,
						email: identity.email,
					},
				},
				wallet: {
					create: {
						balance: 1000n,
						entries: {
							create: {
								amount: 1000n,
								balanceBefore: 0n,
								balanceAfter: 1000n,
								type: "SYSTEM_REWARD",
								originType: "Registration",
								originId: id,
								idempotencyKey: `welcome:${id}`,
								metadata: { reason: "starting_balance", via: identity.provider },
							},
						},
					},
				},
			},
			select: { id: true, username: true },
		});
	const user = registrationIpHash ? await withRegistrationCapacity(registrationIpHash, createUser) : await createUser();
	return { ...user, created: true };
}
