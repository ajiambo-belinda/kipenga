import { prisma } from '../db.js'
import { syncDate } from '../sync/syncDate.js'

const args = process.argv.slice(2)
const save = args.includes('--save')
const date = args.find((a) => /^\d{4}-\d{2}-\d{2}$/.test(a)) ?? new Date().toISOString().slice(0, 10)

syncDate(date, save, true)
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())