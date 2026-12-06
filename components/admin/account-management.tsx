'use client'

import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { RefreshCw, Search, ShieldCheck, UserRoundCog } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

type Account = {
  id: string
  name: string
  email: string
  role: 'learner' | 'tutor' | 'admin'
  accountStatus: 'active' | 'suspended' | 'deactivated'
  accountStatusReason: string | null
  createdAt: string
}

type AccountStatus = Account['accountStatus']

export function AccountManagement() {
  const [accounts, setAccounts] = useState<Account[]>([])
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState('')
  const [role, setRole] = useState('')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [reason, setReason] = useState('')
  const [target, setTarget] = useState<{ account: Account; status: AccountStatus } | null>(null)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const loadAccounts = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const params = new URLSearchParams({ page: String(page), limit: '20' })
      if (search) params.set('q', search)
      if (role) params.set('role', role)
      if (status) params.set('status', status)
      const response = await fetch(`/api/admin/users?${params}`, { cache: 'no-store' })
      const result = await response.json().catch(() => null)
      if (!response.ok) throw new Error(result?.error || 'Could not load accounts.')
      setAccounts(result.users)
      setTotal(result.total)
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load accounts.')
    } finally {
      setLoading(false)
    }
  }, [page, role, search, status])

  useEffect(() => {
    void loadAccounts()
  }, [loadAccounts])

  function applySearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPage(1)
    setSearch(query.trim())
  }

  async function saveAccountStatus() {
    if (!target) return
    const trimmedReason = reason.trim()
    if (target.status !== 'active' && trimmedReason.length < 5) {
      setError('Enter a reason of at least five characters.')
      return
    }
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const response = await fetch(`/api/admin/users/${encodeURIComponent(target.account.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: target.status,
          ...(trimmedReason ? { reason: trimmedReason } : {}),
        }),
      })
      const result = await response.json().catch(() => null)
      if (!response.ok) throw new Error(result?.error || 'Could not update this account.')
      setTarget(null)
      setReason('')
      setNotice(`${target.account.name}'s account is now ${target.status}.`)
      await loadAccounts()
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not update this account.')
    } finally {
      setSaving(false)
    }
  }

  const pageSize = 20
  const pageCount = Math.max(1, Math.ceil(total / pageSize))

  return (
    <section id="accounts" className="dashboard-panel" aria-labelledby="account-management-heading">
      <div className="dashboard-panel-heading">
        <div>
          <p className="section-kicker">Platform accounts</p>
          <h2 id="account-management-heading">Tutor and learner management</h2>
          <p>Review account roles and activate, suspend, or deactivate non-admin accounts.</p>
        </div>
        <UserRoundCog aria-hidden="true" />
      </div>

      <form onSubmit={applySearch} className="mt-5 grid gap-3 sm:grid-cols-[minmax(12rem,1fr)_auto_auto_auto] sm:items-end">
        <label className="form-field" htmlFor="account-search">
          <span>Name or email</span>
          <Input id="account-search" value={query} maxLength={100} onChange={(event) => setQuery(event.target.value)} />
        </label>
        <label className="form-field" htmlFor="account-role">
          <span>Role</span>
          <select id="account-role" className="select-control" value={role} onChange={(event) => { setRole(event.target.value); setPage(1) }}>
            <option value="">All roles</option>
            <option value="learner">Learners</option>
            <option value="tutor">Tutors</option>
            <option value="admin">Admin</option>
          </select>
        </label>
        <label className="form-field" htmlFor="account-status">
          <span>Status</span>
          <select id="account-status" className="select-control" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1) }}>
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
            <option value="deactivated">Deactivated</option>
          </select>
        </label>
        <div className="flex gap-2">
          <Button type="submit" variant="outline" disabled={loading}>
            <Search data-icon="inline-start" aria-hidden="true" /> Search
          </Button>
          <Button type="button" variant="outline" aria-label="Refresh accounts" onClick={() => void loadAccounts()} disabled={loading}>
            <RefreshCw aria-hidden="true" />
          </Button>
        </div>
      </form>

      {error && <p role="alert" className="form-error mt-4">{error}</p>}
      {notice && <p role="status" className="form-feedback mt-4">{notice}</p>}

      <div className="mt-4 divide-y rounded-xl border">
        {accounts.map((account) => (
          <article key={account.id} className="flex flex-wrap items-center justify-between gap-4 p-4">
            <div className="min-w-52">
              <strong className="block">{account.name}</strong>
              <span className="text-sm text-muted-foreground">{account.email}</span>
              <p className="mt-1 text-xs text-muted-foreground">
                Joined {new Date(account.createdAt).toLocaleDateString('en-IN')}
                {account.accountStatusReason ? ` · ${account.accountStatusReason}` : ''}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant="outline">{account.role}</Badge>
              <Badge variant={account.accountStatus === 'active' ? 'default' : 'outline'}>{account.accountStatus}</Badge>
            </div>
            {account.role !== 'admin' && (
              <div className="flex flex-wrap gap-2">
                {account.accountStatus === 'active' ? (
                  <>
                    <Button type="button" size="sm" variant="outline" onClick={() => { setReason(''); setTarget({ account, status: 'suspended' }) }}>Suspend</Button>
                    <Button type="button" size="sm" variant="outline" onClick={() => { setReason(''); setTarget({ account, status: 'deactivated' }) }}>Deactivate</Button>
                  </>
                ) : (
                  <Button type="button" size="sm" onClick={() => { setReason(''); setTarget({ account, status: 'active' }) }}>
                    <ShieldCheck data-icon="inline-start" aria-hidden="true" /> Activate
                  </Button>
                )}
              </div>
            )}
          </article>
        ))}
        {!loading && accounts.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">No accounts match those filters.</p>}
        {loading && accounts.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">Loading accounts…</p>}
      </div>

      {pageCount > 1 && (
        <div className="mt-4 flex items-center justify-between text-sm">
          <span>Page {page} of {pageCount} · {total} accounts</span>
          <div className="flex gap-2">
            <Button type="button" size="sm" variant="outline" disabled={page <= 1 || loading} onClick={() => setPage((value) => value - 1)}>Previous</Button>
            <Button type="button" size="sm" variant="outline" disabled={page >= pageCount || loading} onClick={() => setPage((value) => value + 1)}>Next</Button>
          </div>
        </div>
      )}

      {target && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setTarget(null) }}>
          <section role="dialog" aria-modal="true" aria-labelledby="account-decision-heading" className="w-full max-w-lg rounded-2xl bg-background p-6 shadow-xl">
            <h3 id="account-decision-heading" className="text-lg font-semibold">
              {target.status === 'active' ? 'Activate account' : `${target.status === 'suspended' ? 'Suspend' : 'Deactivate'} account`}
            </h3>
            <p className="mt-2 text-sm text-muted-foreground">{target.account.name} · {target.account.email}</p>
            {target.status !== 'active' && (
              <label className="form-field mt-4">
                <span>Reason (required)</span>
                <Textarea value={reason} onChange={(event) => setReason(event.target.value)} minLength={5} maxLength={500} rows={3} />
              </label>
            )}
            {error && <p role="alert" className="form-error mt-3">{error}</p>}
            <div className="mt-5 flex justify-end gap-2">
              <Button type="button" variant="outline" disabled={saving} onClick={() => setTarget(null)}>Cancel</Button>
              <Button type="button" disabled={saving || (target.status !== 'active' && reason.trim().length < 5)} onClick={() => void saveAccountStatus()}>
                {saving ? 'Saving…' : 'Confirm'}
              </Button>
            </div>
          </section>
        </div>
      )}
    </section>
  )
}
