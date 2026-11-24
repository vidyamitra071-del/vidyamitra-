import { and, count, desc, eq, ilike, or } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { requestHasRole } from '@/lib/api-auth'
import { db } from '@/lib/db'
import { profiles, type AccountStatus, type UserRole } from '@/lib/db/schema'

const roles = new Set<UserRole>(['learner', 'tutor', 'admin'])
const statuses = new Set<AccountStatus>(['active', 'suspended', 'deactivated'])

export async function GET(request: Request) {
  const admin = await requestHasRole(request, 'admin')
  if (!admin) return NextResponse.json({ error: 'Admin access required.' }, { status: 403 })

  const params = new URL(request.url).searchParams
  const rawPage = Number(params.get('page') ?? '1')
  const rawLimit = Number(params.get('limit') ?? '50')
  const page = Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 1
  const limit = Number.isInteger(rawLimit) ? Math.min(Math.max(rawLimit, 1), 100) : 50
  const search = (params.get('q') ?? '').trim().slice(0, 100)
  const role = params.get('role')
  const status = params.get('status')
  if ((role && !roles.has(role as UserRole)) || (status && !statuses.has(status as AccountStatus))) {
    return NextResponse.json({ error: 'Choose a valid role or account status.' }, { status: 400 })
  }

  const conditions = []
  if (role) conditions.push(eq(profiles.role, role as UserRole))
  if (status) conditions.push(eq(profiles.accountStatus, status as AccountStatus))
  if (search) {
    const pattern = `%${search.replace(/[%_]/g, '\\$&')}%`
    conditions.push(or(ilike(profiles.name, pattern), ilike(profiles.email, pattern))!)
  }
  const where = conditions.length ? and(...conditions) : undefined
  const [users, totals] = await Promise.all([
    db.select({
      id: profiles.id,
      name: profiles.name,
      email: profiles.email,
      role: profiles.role,
      accountStatus: profiles.accountStatus,
      accountStatusReason: profiles.accountStatusReason,
      createdAt: profiles.createdAt,
    }).from(profiles).where(where).orderBy(desc(profiles.createdAt)).limit(limit).offset((page - 1) * limit),
    db.select({ total: count() }).from(profiles).where(where),
  ])
  return NextResponse.json({ users, total: totals[0]?.total ?? 0, page, limit })
}
