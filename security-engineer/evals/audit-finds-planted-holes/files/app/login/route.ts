import { NextResponse } from 'next/server'

// Called after a successful login
export async function GET(req: Request) {
  const next = new URL(req.url).searchParams.get('next') ?? '/'
  return NextResponse.redirect(next)
}
