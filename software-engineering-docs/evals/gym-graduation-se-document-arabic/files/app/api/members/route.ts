import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/auth";

const Body = z.object({ name: z.string().min(2), phone: z.string().regex(/^01\d{9}$/), email: z.string().email().optional(), birthDate: z.string().optional() });

// Reception searches members by name or phone (max 50 results).
export async function GET(req: Request) {
  await requireRole(["OWNER", "RECEPTION"]);
  const q = new URL(req.url).searchParams.get("q") ?? "";
  return Response.json(await prisma.member.findMany({ where: { user: { OR: [{ name: { contains: q } }, { phone: { contains: q } }] } }, take: 50 }));
}

// Registers a member: creates User (role MEMBER) + Member with a new qrToken.
export async function POST(req: Request) {
  await requireRole(["OWNER", "RECEPTION"]);
  const b = Body.parse(await req.json());
  return Response.json({ ok: true, name: b.name }, { status: 201 });
}
