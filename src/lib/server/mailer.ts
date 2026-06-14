// Pluggable outbound mail. For now the only transport logs the message to
// the server console (grab reset links from there in dev). A real provider
// (Resend, SES, Postmark…) can be slotted in here later, gated on env, with
// no change to callers.
export interface Mail {
	to: string;
	subject: string;
	text: string;
}

export async function sendMail(mail: Mail): Promise<void> {
	// eslint-disable-next-line no-console
	console.log(
		`\n──────── email ────────\n  to: ${mail.to}\n  subject: ${mail.subject}\n\n${mail.text}\n────────────────────────\n`
	);
}
