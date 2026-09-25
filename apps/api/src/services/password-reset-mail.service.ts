import { Resend } from "resend";
import { env } from "../lib/config.js";

type MailPayload = {
	from: string;
	to: string;
	template: { id: string; variables: { USERNAME: string; RESET_URL: string } };
};
type MailSender = (payload: MailPayload) => Promise<{ error: { message: string } | null }>;
type MailConfig = { apiKey: string; templateId: string; webOrigin: string };

export async function sendPasswordResetEmail(
	user: { email: string; username: string; token: string },
	sender?: MailSender,
	config: MailConfig = { apiKey: env.RESEND_API_KEY, templateId: env.RESEND_PASSWORD_RESET_TEMPLATE_ID, webOrigin: env.WEB_ORIGIN }
): Promise<void> {
	if (!config.apiKey || !config.templateId) throw new Error("Password reset email is not configured");
	const url = new URL("/reset-password", config.webOrigin);
	url.searchParams.set("token", user.token);
	const send = sender ?? ((payload: MailPayload) => new Resend(config.apiKey).emails.send(payload));
	const { error } = await send({
		from: "WikiCard <wikicard@alexistb.com>",
		to: user.email,
		template: { id: config.templateId, variables: { USERNAME: user.username, RESET_URL: url.toString() } },
	});
	if (error) throw new Error(`Password reset email failed: ${error.message}`);
}
