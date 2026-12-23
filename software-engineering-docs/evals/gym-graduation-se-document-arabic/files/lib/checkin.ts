import { prisma } from "./db";

// Decides whether a scanned member may enter.
export async function canEnter(qrToken: string, now: Date) {
  const m = await prisma.member.findUnique({ where: { qrToken }, include: { subscriptions: true, checkIns: { orderBy: { at: "desc" }, take: 1 } } });
  if (!m) return { ok: false, reason: "UNKNOWN_CARD" };
  const sub = m.subscriptions.find((s) => s.status === "ACTIVE" && s.startsAt <= now && s.endsAt >= now);
  if (!sub) {
    if (m.subscriptions.some((s) => s.status === "FROZEN")) return { ok: false, reason: "FROZEN" };
    return { ok: false, reason: "NO_ACTIVE_PLAN" };
  }
  const last = m.checkIns[0];
  if (last && now.getTime() - last.at.getTime() < 60 * 60 * 1000) return { ok: false, reason: "ALREADY_IN" };
  if (sub.endsAt.getTime() - now.getTime() < 3 * 24 * 3600 * 1000) return { ok: true, warn: "EXPIRES_SOON" };
  return { ok: true };
}
