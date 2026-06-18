import { env } from '$env/dynamic/private';

const apikey = env.RESEND_API_KEY;
const mailfrom = env.MAIL_FROM;
const url = 'https://api.resend.com/emails';

export interface Mail {
	to: string;
	subject: string;
	text: string;
}

export async function sendMail(mail: Mail): Promise<boolean> {
	// eslint-disable-next-line no-console
	if (apikey == null || mailfrom == null)
	{
		console.log(
			`\n──────── email ────────\n  to: ${mail.to}\n  subject: ${mail.subject}\n\n${mail.text}\n────────────────────────\n`
		);
		return false;
	}

	try
	{
		const response = await fetch(url, {
			method: 'POST',
			body: JSON.stringify({ "from": mailfrom, "to": mail.to, "subject": mail.subject, "text": mail.text }),
			headers: {'Authorization': `Bearer ${apikey}`, 'Content-Type': 'application/json'} });
		  
		if (!response.ok) 
		{
			console.error('Resend failed', response.status, await response.text());
			return false;
		}
		return true;
	}
	catch (err)
	{
		console.error(err)
		return false;
	}
}
