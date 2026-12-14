import { NextResponse } from 'next/server';
import { getSlots } from '@/lib/slots';

export async function GET(req: Request) {
  const url = new URL(req.url);
  const slots = await getSlots(
    Number(url.searchParams.get('stylistId')),
    Number(url.searchParams.get('serviceId')),
    url.searchParams.get('date') ?? '',
  );
  return NextResponse.json({ slots: slots.map((s) => s.time) });
}
