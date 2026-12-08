import { NextResponse, type NextRequest } from 'next/server';

// Send Egyptians to Arabic and everyone else to English
export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const country = req.headers.get('x-vercel-ip-country') ?? 'US';
  const wanted = country === 'EG' ? 'ar' : 'en';
  const current = pathname.split('/')[1];
  if (current !== wanted) {
    const rest = ['ar', 'en'].includes(current) ? pathname.slice(3) : pathname;
    return NextResponse.redirect(new URL(`/${wanted}${rest}`, req.url));
  }
  return NextResponse.next();
}

export const config = { matcher: ['/((?!_next|api|favicon.ico|covers).*)'] };
