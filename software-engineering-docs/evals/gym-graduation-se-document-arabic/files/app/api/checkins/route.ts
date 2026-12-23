import { canEnter } from "@/lib/checkin";
import { requireRole } from "@/lib/auth";
export async function POST(req: Request) { const u = await requireRole(["OWNER", "RECEPTION"]); const { qr } = await req.json(); const r = await canEnter(qr, new Date()); /* on ok: CheckIn(byUserId = u.id) */ return Response.json(r); }
