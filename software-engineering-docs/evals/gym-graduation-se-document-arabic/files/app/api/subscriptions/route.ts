import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/auth";
// POST: sell a plan to a member (cash or card at the desk); PATCH ?id=&action=freeze|unfreeze|cancel
export async function POST(req: Request) { await requireRole(["OWNER", "RECEPTION"]); /* endsAt = startsAt + plan.months */ return Response.json({ ok: true }, { status: 201 }); }
export async function PATCH(req: Request) { await requireRole(["OWNER", "RECEPTION"]); /* freeze up to plan.maxFreezeDays, extends endsAt */ return Response.json({ ok: true }); }
