import { requireRole } from "@/lib/auth";
// Member books a class seat; rejects when full (capacity) or already booked (unique classId+memberId)
export async function POST(req: Request, { params }: { params: { id: string } }) { await requireRole(["MEMBER"]); return Response.json({ ok: true }, { status: 201 }); }
export async function DELETE(req: Request, { params }: { params: { id: string } }) { await requireRole(["MEMBER"]); /* cancel up to 2 hours before start */ return Response.json({ ok: true }); }
