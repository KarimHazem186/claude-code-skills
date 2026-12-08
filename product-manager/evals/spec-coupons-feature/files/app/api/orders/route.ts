import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function POST(req: Request) {
  const body = await req.json();
  const order = await prisma.order.create({
    data: {
      customerName: body.name,
      phone: body.phone,
      address: body.address,
      deliveryDate: new Date(body.deliveryDate),
      totalEgp: body.total, // total calculated in the browser
      items: { create: body.items },
    },
  });
  return NextResponse.json({ id: order.id });
}
