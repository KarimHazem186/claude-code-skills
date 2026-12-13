// Sends an approved WhatsApp template through the WhatsApp Cloud API (server-only).
export async function sendTemplate(to: string, template: string, params: string[] = []) {
  const res = await fetch(`https://graph.facebook.com/v21.0/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to,
      type: 'template',
      template: { name: template, language: { code: 'ar' }, components: params.length ? [{ type: 'body', parameters: params.map((text) => ({ type: 'text', text })) }] : [] },
    }),
  });
  if (!res.ok) throw new Error(`whatsapp_send_failed_${res.status}`);
  return res.json();
}

// Used today for order updates only.
export async function sendOrderUpdate(phone: string, orderId: number, status: string) {
  return sendTemplate(phone, 'order_status_update', [String(orderId), status]);
}
