import { NextResponse } from 'next/server'
import { handleAdminLogin } from '@/lib/admin-security'
import { getAdminSession, getSessionCookieName } from '@/lib/auth'

export const runtime = 'nodejs'

export async function POST(request: Request) {
  return handleAdminLogin(request)
}

export async function GET() {
  const session = await getAdminSession()
  return NextResponse.json({ authenticated: Boolean(session), username: session?.username || null })
}

export async function DELETE() {
  const response = NextResponse.json({ success: true })
  response.cookies.delete(getSessionCookieName())
  response.cookies.delete('admin-auth')
  return response
}
