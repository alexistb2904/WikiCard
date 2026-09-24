import type { buildApp } from "../src/app.js";

type TestApp = Awaited<ReturnType<typeof buildApp>>;

export async function captchaProof(app: TestApp, purpose: "login" | "register") {
	const response = await app.inject({ method: "GET", url: `/auth/captcha?purpose=${purpose}` });
	if (response.statusCode !== 200) throw new Error(`captcha challenge failed: ${response.body}`);
	const body = response.json() as { id: string; debugAnswer?: string };
	if (!body.debugAnswer) throw new Error("test captcha did not expose its test-only answer");
	return { captchaId: body.id, captchaAnswer: body.debugAnswer };
}
