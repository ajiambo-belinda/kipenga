import { prisma } from '../db.js'
import { getTeamForm } from './teamForm.js'

export type AskResult =
  | {
      kind: 'recent_matches'
      team: { id: number; name: string }
      limit: number
      form: Awaited<ReturnType<typeof getTeamForm>>
    }
  | { kind: 'unsupported' | 'team_not_found'; message: string }

const numberWords: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
}

function normalizeText(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function getRequestedLimit(question: string) {
  const count = normalizeText(question).match(
    /\b(?:last|past|previous)\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b/,
  )
  if (!count) return 5

  const value = numberWords[count[1]] ?? Number(count[1])
  return Number.isFinite(value) && value > 0 ? Math.min(value, 20) : 5
}

export async function answerQuestion(question: string): Promise<AskResult> {
  const normalizedQuestion = normalizeText(question)
  const asksAboutRecentMatches =
    /\b(last|latest|recent|previous)\b/.test(normalizedQuestion) &&
    /\b(match|matches|game|games|result|results|played)\b/.test(normalizedQuestion)

  if (!asksAboutRecentMatches) {
    return {
      kind: 'unsupported',
      message: 'I can look up a team’s recent or last played matches. Try: “Show Arsenal’s last 5 matches.”',
    }
  }

  const normalizedQuestionWithBoundaries = ` ${normalizedQuestion} `
  const teams = await prisma.team.findMany({ select: { id: true, name: true } })
  const team = teams
    .filter((candidate) =>
      normalizedQuestionWithBoundaries.includes(` ${normalizeText(candidate.name)} `),
    )
    .sort((a, b) => normalizeText(b.name).length - normalizeText(a.name).length)[0]

  if (!team) {
    return {
      kind: 'team_not_found',
      message: 'I couldn’t identify a team in that question. Use the team name as shown in Kipenga.',
    }
  }

  const limit = getRequestedLimit(question)
  const form = await getTeamForm(team.id, limit)
  return { kind: 'recent_matches', team, limit, form }
}
