import { Resend } from 'resend';

export const resend = new Resend(process.env.RESEND_API_KEY);

export async function addToAudience(email: string, firstName: string) {
  await resend.contacts.create({ audienceId: process.env.RESEND_AUDIENCE_ID!, email, firstName, unsubscribed: false });
}
