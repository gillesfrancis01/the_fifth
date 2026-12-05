import { NextResponse } from 'next/server'
import { ADMIN_COOKIE, adminCookieOptions, getExpectedAdminToken, verifyAdminPassword } from '@/utils/adminAuth'
import { clearLoginFailures, clientKey, isLoginBlocked, recordLoginFailure } from '@/utils/loginThrottle'

export async function POST(request: Request) {
  if (!process.env.ADMIN_PASSWORD) {
    return NextResponse.json(
      { message: "L'accès administrateur n'est pas configuré." },
      { status: 500 }
    )
  }

  const throttleKey = `admin:${clientKey(request)}`
  if (isLoginBlocked(throttleKey)) {
    return NextResponse.json(
      { message: 'Trop de tentatives. Veuillez réessayer dans quelques minutes.' },
      { status: 429 }
    )
  }

  let password: string | undefined

  try {
    const body = await request.json()
    password = body?.password
  } catch {
    return NextResponse.json({ message: 'Requête invalide.' }, { status: 400 })
  }

  if (typeof password !== 'string' || !password) {
    return NextResponse.json({ message: 'Mot de passe requis.' }, { status: 400 })
  }

  let token: string
  try {
    if (!(await verifyAdminPassword(password))) {
      recordLoginFailure(throttleKey)
      return NextResponse.json({ message: 'Identifiants incorrects.' }, { status: 401 })
    }
    token = await getExpectedAdminToken()
  } catch (error) {
    console.error('Admin login failed', error)
    return NextResponse.json(
      { message: 'Connexion impossible pour le moment. Réessayez dans quelques minutes.' },
      { status: 503 }
    )
  }

  clearLoginFailures(throttleKey)
  const response = NextResponse.json({ success: true })
  response.cookies.set(ADMIN_COOKIE, token, adminCookieOptions())
  return response
}
