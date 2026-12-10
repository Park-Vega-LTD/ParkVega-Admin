import { jwtVerify } from 'jose'
import { NextRequest, NextResponse } from 'next/server'
import { apiHeaders } from '@/lib/forwarded'
import { API_URL } from '@/lib/api-url'
import { setAuthCookies } from '@/lib/auth'
import { isStaffRole } from '@/lib/roles'
import type { User } from '@/types/api'

interface LoginResponseData {
  user: User
  access_token: string
  refresh_token: string
  expires_in: number
}

const JWT_SECRET_KEY = new TextEncoder().encode(process.env.JWT_SECRET)

interface RestEnvelope<T> {
  data: T
}

/**
 * POST /api/auth/login
 *
 * Reads { email, password }, calls the REST API POST /auth/login and, when the
 * account is staff or admin, sets httpOnly auth cookies and returns the user.
 * Visitor accounts are refused with 403 and get no cookies, so a customer
 * login never opens a session on the console.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  let body: { email?: string; password?: string }

  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ message: 'Invalid request body.' }, { status: 400 })
  }

  const { email, password } = body

  try {
    const apiRes = await fetch(`${API_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...apiHeaders(request.headers) },
      body: JSON.stringify({ email, password }),
    })

    if (apiRes.status === 401) {
      return NextResponse.json({ message: 'Incorrect email or password.' }, { status: 401 })
    }

    // /auth allows 10 requests a minute per IP, and park staff may share one.
    if (apiRes.status === 429) {
      return NextResponse.json(
        { message: 'Too many sign-in attempts. Please wait a minute and try again.' },
        { status: 429 }
      )
    }

    if (!apiRes.ok) {
      return NextResponse.json({ message: 'Something went wrong.' }, { status: 500 })
    }

    const envelope: RestEnvelope<LoginResponseData> = await apiRes.json()
    const { user, access_token, refresh_token, expires_in } = envelope.data

    if (!isStaffRole(user.role)) {
      // Revoke the refresh token we will not be using.
      await fetch(`${API_URL}/auth/logout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...apiHeaders(request.headers) },
        body: JSON.stringify({ refresh_token }),
      }).catch(() => undefined)
      return NextResponse.json({ message: 'This account does not have staff access.' }, { status: 403 })
    }

    // The proxy verifies the access token with JWT_SECRET on every page. If
    // this console's secret differs from the API's, the token would be
    // rejected and the editor silently bounced back to /login, so refuse here
    // with a clear error instead.
    try {
      await jwtVerify(access_token, JWT_SECRET_KEY)
    } catch {
      console.error(
        'Login: the API issued a token this console cannot verify. JWT_SECRET must equal the API\'s JWT_SECRET.'
      )
      return NextResponse.json(
        { message: 'Sign-in is misconfigured on the server. Please contact an administrator.' },
        { status: 500 }
      )
    }

    const response = NextResponse.json({ user }, { status: 200 })
    setAuthCookies(response, access_token, refresh_token, expires_in)

    return response
  } catch {
    return NextResponse.json({ message: 'Something went wrong.' }, { status: 500 })
  }
}
