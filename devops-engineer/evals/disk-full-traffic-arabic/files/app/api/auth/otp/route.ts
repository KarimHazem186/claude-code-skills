import { NextResponse } from "next/server";
import { sendSms } from "@/lib/sms";
import { db } from "@/lib/db";

// Sends a login code by SMS. Called from the login page.
export async function POST(req: Request) {
  const { phone } = await req.json();
  if (!phone) return NextResponse.json({ error: "phone required" }, { status: 400 });
  const code = String(Math.floor(100000 + Math.random() * 900000));
  await db.otp.create({ data: { phone, code, expiresAt: new Date(Date.now() + 5 * 60_000) } });
  console.log("OTP request", { phone, code, ip: req.headers.get("x-real-ip") });
  await sendSms(phone, `Your myshop code is ${code}`);
  return NextResponse.json({ ok: true });
}
