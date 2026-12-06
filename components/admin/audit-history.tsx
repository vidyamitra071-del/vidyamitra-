'use client'

import { useCallback, useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

type AuditEntry = {
  id: string
  actorId: string
  action: string
  targetType: string
  targetId: string | null
  details: Record<string, unknown>
  createdAt: string
}

export function AuditHistory() {
  const [entries, setEntries] = useState<AuditEntry[]>([])
  const [action, setAction] = useState('')
  const [filter, setFilter] = useState('')
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const loadEntries = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const params = new URLSearchParams({ page: String(page), limit: '25' })
      if (filter) params.set('action', filter)
      const response = await fetch(`/api/admin/audit-log?${params}`, { cache: 'no-store' })
      const result = await response.json().catch(() => null)
      if (!response.ok) throw new Error(result?.error || 'Could not load audit history.')
      setEntries(result.entries)
      setTotal(result.total)
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load audit history.')
    } finally {
      setLoading(false)
    }
  }, [filter, page])

  useEffect(() => {
    void loadEntries()
  }, [loadEntries])

  const pageCount = Math.max(1, Math.ceil(total / 25))

  return (
    <section id="audit-history" className="dashboard-panel" aria-labelledby="audit-history-heading">
      <div className="dashboard-panel-heading">
        <div>
          <p className="section-kicker">Accountability</p>
          <h2 id="audit-history-heading">Audit history</h2>
          <p>Read-only record of administrative and account activity.</p>
        </div>
        <Button type="button" variant="outline" aria-label="Refresh audit history" disabled={loading} onClick={() => void loadEntries()}>
          <RefreshCw aria-hidden="true" />
        </Button>
      </div>

      <label className="form-field mt-4 max-w-md" htmlFor="audit-action-filter">
        <span>Filter by action</span>
        <Input id="audit-action-filter" value={action} maxLength={100} placeholder="For example: tutor_verification_approved" onChange={(event) => setAction(event.target.value)} onBlur={() => { setPage(1); setFilter(action.trim()) }} onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            setPage(1)
            setFilter(action.trim())
          }
        }} />
      </label>

      {error && <p role="alert" className="form-error mt-4">{error}</p>}
      <div className="mt-4 divide-y rounded-xl border">
        {entries.map((entry) => (
          <article key={entry.id} className="space-y-2 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong>{entry.action.replaceAll('_', ' ')}</strong>
              <time className="text-sm text-muted-foreground" dateTime={entry.createdAt}>
                {new Date(entry.createdAt).toLocaleString('en-IN')}
              </time>
            </div>
            <p className="text-sm text-muted-foreground">
              Actor {entry.actorId} · {entry.targetType}{entry.targetId ? ` · ${entry.targetId}` : ''}
            </p>
            {Object.keys(entry.details ?? {}).length > 0 && (
              <pre className="overflow-x-auto whitespace-pre-wrap break-words rounded-lg bg-muted p-3 text-xs">
                {JSON.stringify(entry.details, null, 2)}
              </pre>
            )}
          </article>
        ))}
        {!loading && entries.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">No audit entries match this filter.</p>}
        {loading && entries.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">Loading audit history…</p>}
      </div>
      {pageCount > 1 && (
        <div className="mt-4 flex items-center justify-between text-sm">
          <span>Page {page} of {pageCount} · {total} entries</span>
          <div className="flex gap-2">
            <Button type="button" size="sm" variant="outline" disabled={page <= 1 || loading} onClick={() => setPage((value) => value - 1)}>Previous</Button>
            <Button type="button" size="sm" variant="outline" disabled={page >= pageCount || loading} onClick={() => setPage((value) => value + 1)}>Next</Button>
          </div>
        </div>
      )}
    </section>
  )
}
