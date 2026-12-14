export async function sendSms(to: string, text: string) {
  const res = await fetch(process.env.SMS_API_URL!, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.SMS_API_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ to, text }),
  });
  if (!res.ok) throw new Error(`SMS failed with ${res.status}`);
}
