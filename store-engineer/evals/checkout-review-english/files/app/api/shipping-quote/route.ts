import { shippingFeeFor } from '@/lib/shipping';

export async function GET(req: Request) {
  const url = new URL(req.url);
  const governorate = url.searchParams.get('governorate') ?? '';
  const subtotal = Number.parseInt(url.searchParams.get('subtotal') ?? '0', 10);
  try {
    return Response.json({ fee: shippingFeeFor(governorate, subtotal) });
  } catch {
    return Response.json({ error: 'UNKNOWN_GOVERNORATE' }, { status: 400 });
  }
}
