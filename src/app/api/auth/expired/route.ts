import { NextRequest, NextResponse } from 'next/server'
import { clearAuthCookies } from '@/lib/auth'

/**
 * GET /api/auth/expired
 *
 * Where serverFetch sends the browser when the REST API rejects the session
 * with a 401 (revoked, deactivated, or signed out elsewhere) even though the
 * access cookie still verifies here. A Server Component can't clear cookies,
 * so this route does, then sends the user to sign in again. Without it the
 * proxy would see a valid-looking token and bounce /login back to /admin.
 */
export function GET(request: NextRequest): NextResponse {
  const url = request.nextUrl.clone()
  url.pathname = '/login'
  url.search = ''
  const response = NextResponse.redirect(url)
  clearAuthCookies(response)
  return response
}
