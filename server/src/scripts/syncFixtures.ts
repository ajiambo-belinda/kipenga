import { prisma } from '../db.js'
import { syncDate } from '../sync/syncDate.js'

const args = process.argv.slice(2)
const save = args.includes('--save')
const date = args.find((a) => /^\d{4}-\d{2}-\d{2}$/.test(a)) ?? new Date().toISOString().slice(0, 10)
const dateWindow = args.includes('--three-day-window')
  ? [-1, 0, 1]
  : args.includes('--today-and-tomorrow')
    ? [0, 1]
    : [null]
const dates = dateWindow.map((offset) => {
  if (offset === null) return date
  const day = new Date(`${date}T00:00:00.000Z`)
  day.setUTCDate(day.getUTCDate() + offset)
  return day.toISOString().slice(0, 10)
})

async function main() {
  for (const day of dates) {
    await syncDate(day, save, true)
  }
}

main()
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())