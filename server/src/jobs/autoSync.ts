import { syncDate } from '../sync/syncDate.js'

const MINUTES = Number(process.env.AUTO_SYNC_MINUTES ?? 30)
let running = false
let tick = 0

function utcDate(offsetDays: number) {
  const d = new Date()
  d.setUTCDate(d.getUTCDate() + offsetDays)
  return d.toISOString().slice(0, 10)
}

async function run(dates: string[]) {
  if (running) return // never let two syncs overlap
  running = true
  try {
    for (const date of dates) {
      const r = await syncDate(date, true)
      console.log(
        `[auto-sync] ${date}: ${r.created} new, ${r.updated} updated, ${r.requestsLeft ?? '?'} requests left`,
      )
    }
  } catch (e) {
    console.error('[auto-sync] failed:', e instanceof Error ? e.message : e)
  } finally {
    running = false
  }
}

export function startAutoSync() {
  if (process.env.AUTO_SYNC !== 'true') {
    console.log('[auto-sync] off (set AUTO_SYNC=true in .env to turn it on)')
    return
  }
  console.log(
    `[auto-sync] on: yesterday, today and tomorrow on startup; today every ${MINUTES} min, yesterday and tomorrow every 12th run`,
  )
  void run([utcDate(-1), utcDate(0), utcDate(1)])
  setInterval(() => {
    tick++
    const dates = [utcDate(0)]
    if (tick % 12 === 0) dates.push(utcDate(-1), utcDate(1))
    void run(dates)
  }, MINUTES * 60_000)
}