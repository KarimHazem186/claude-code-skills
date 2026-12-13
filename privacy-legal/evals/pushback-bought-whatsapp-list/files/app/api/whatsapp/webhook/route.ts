export async function GET(req: Request) {
  const url = new URL(req.url);
  if (url.searchParams.get('hub.verify_token') === process.env.WHATSAPP_VERIFY_TOKEN) {
    return new Response(url.searchParams.get('hub.challenge'));
  }
  return new Response('forbidden', { status: 403 });
}

export async function POST(req: Request) {
  const payload = await req.json();
  // delivery statuses and incoming replies (not processed yet)
  void payload;
  return Response.json({ ok: true });
}
