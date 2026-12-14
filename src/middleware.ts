import { NextRequest, NextResponse } from 'next/server';

const passPrefixes = [
  '/api/',
  '/_next/',
  '/choice/',
  '/virtual-pet',
  '/configure/virtual-pet',
  '/favicon.ico',
  '/robots.txt',
  '/sitemap.xml',
];

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (passPrefixes.some((prefix) => pathname.startsWith(prefix)) || pathname === '/') {
    if (pathname === '/') {
      const destination = request.nextUrl.clone();
      destination.pathname = '/choice/index.html';
      return NextResponse.redirect(destination, 307);
    }
    return NextResponse.next();
  }

  const destination = request.nextUrl.clone();
  destination.pathname = '/choice/index.html';
  destination.search = '';
  return NextResponse.redirect(destination, 307);
}

export const config = {
  matcher: ['/((?!.*\\.).*)'],
};
