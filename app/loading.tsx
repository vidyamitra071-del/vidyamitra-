import { LoaderCircle } from 'lucide-react'

export default function Loading() {
  return (
    <main className="flex min-h-[70vh] items-center justify-center px-5 py-16" aria-busy="true">
      <div role="status" className="flex max-w-sm flex-col items-center gap-4 text-center">
        <span className="grid size-12 place-items-center rounded-full bg-secondary text-primary">
          <LoaderCircle className="size-6 animate-spin" aria-hidden="true" />
        </span>
        <div className="flex flex-col gap-1">
          <p className="font-medium">Loading your next step…</p>
          <p className="text-sm text-muted-foreground">Just a moment while your page gets ready.</p>
        </div>
      </div>
    </main>
  )
}
