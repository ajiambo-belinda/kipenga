import { getHeadToHead } from './headToHead.js'
import { getTeamForm } from './teamForm.js'
import { prisma } from '../db.js'

export type AskSource = { label: string; teamId?: number; teamName?: string }
export type AskToolResult = { data: unknown; sources: AskSource[] }

const teamAliases: Record<string, string[]> = {
  'man city': ['manchester city'],
  'man united': ['manchester united'],
  "nott'm forest": ['nottingham forest'],
  'nott m forest': ['nottingham forest'],
}

export const askTools = [
  {
    type: 'function',
    function: {
      name: 'get_team_form',
      description: 'Read recent finished match results saved for one Kipenga team.',
      strict: true,
      parameters: {
        type: 'object',
        properties: {
          teamName: { type: 'string', description: 'Exact or commonly used team name.' },
          limit: { type: 'integer', minimum: 1, maximum: 10 },
        },
        required: ['teamName', 'limit'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_head_to_head',
      description: 'Read saved head-to-head results for two Kipenga teams.',
      strict: true,
      parameters: {
        type: 'object',
        properties: {
          teamA: { type: 'string' },
          teamB: { type: 'string' },
          limit: { type: 'integer', minimum: 1, maximum: 10 },
        },
        required: ['teamA', 'teamB', 'limit'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_saved_matches',
      description: 'Search saved Kipenga match records for one or two named teams.',
      strict: true,
      parameters: {
        type: 'object',
        properties: {
          teamName: { type: 'string', description: 'One or two team names to look up.' },
          limit: { type: 'integer', minimum: 1, maximum: 10 },
        },
        required: ['teamName', 'limit'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_var_incidents',
      description:
        'Search recorded VAR-related event entries by a named team, an incident keyword, or both. These entries are not verified official VAR rulings.',
      strict: true,
      parameters: {
        type: 'object',
        properties: {
          teamName: { type: 'string', description: 'A team name, or an empty string if unknown.' },
          keyword: { type: 'string', description: 'An incident term, or an empty string if unknown.' },
          limit: { type: 'integer', minimum: 1, maximum: 10 },
        },
        required: ['teamName', 'keyword', 'limit'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_referee_matches',
      description: 'Read saved matches and score/card records for a named referee.',
      strict: true,
      parameters: {
        type: 'object',
        properties: {
          refereeName: { type: 'string' },
          limit: { type: 'integer', minimum: 1, maximum: 10 },
        },
        required: ['refereeName', 'limit'],
        additionalProperties: false,
      },
    },
  },
] as const

function normalizeText(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function teamNameMatches(input: string, teamName: string) {
  const search = normalizeText(input)
  const stored = normalizeText(teamName)
  return (
    search === stored ||
    (teamAliases[search] ?? []).some((alias) => normalizeText(alias) === stored) ||
    (teamAliases[stored] ?? []).some((alias) => normalizeText(alias) === search)
  )
}

async function findTeam(name: string) {
  const teams = await prisma.team.findMany({
    orderBy: { name: 'asc' },
    select: { id: true, name: true },
  })
  return teams.find((team) => teamNameMatches(name, team.name)) ?? null
}

async function findTeamsInText(text: string) {
  const teams = await prisma.team.findMany({
    orderBy: { name: 'asc' },
    select: { id: true, name: true },
  })
  const normalizedText = ` ${normalizeText(text)} `
  const matches = teams
    .flatMap((team) => {
      const stored = normalizeText(team.name)
      const aliases = [
        ...(teamAliases[stored] ?? []),
        ...Object.entries(teamAliases)
          .filter(([, canonicalNames]) => canonicalNames.some((name) => normalizeText(name) === stored))
          .map(([alias]) => alias),
      ]
      return [...new Set([stored, ...aliases.map(normalizeText)])]
        .filter((name) => name && normalizedText.includes(` ${name} `))
        .map((name) => ({ team, name }))
    })
    .sort((a, b) => b.name.length - a.name.length)

  const selected: typeof matches = []
  for (const candidate of matches) {
    if (selected.some(({ team }) => team.id === candidate.team.id)) continue
    if (selected.some(({ name }) => name.endsWith(` ${candidate.name}`))) continue
    selected.push(candidate)
    if (selected.length === 2) break
  }
  return selected.map(({ team }) => team)
}

function parseArguments(value: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(value)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null
    return parsed as Record<string, unknown>
  } catch {
    return null
  }
}

function requiredString(args: Record<string, unknown>, key: string, maxLength = 100) {
  const value = args[key]
  if (typeof value !== 'string' || value.length > maxLength) return null
  return value.trim()
}

function requiredLimit(args: Record<string, unknown>) {
  const value = args.limit
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 10
    ? value
    : null
}

function invalidToolInput(message: string): AskToolResult {
  return { data: { error: message }, sources: [] }
}

export async function executeAskTool(name: string, rawArguments: string): Promise<AskToolResult> {
  const args = parseArguments(rawArguments)
  if (!args) return invalidToolInput('The lookup arguments were invalid.')

  const limit = requiredLimit(args)
  if (limit === null) return invalidToolInput('The requested result limit must be between 1 and 10.')

  if (name === 'get_team_form') {
    const teamName = requiredString(args, 'teamName')
    if (!teamName) return invalidToolInput('Provide a team name.')
    const team = await findTeam(teamName)
    if (!team) return { data: { message: `No saved Kipenga team matches "${teamName}".` }, sources: [] }

    const form = await getTeamForm(team.id, limit)
    return {
      data: { team: team.name, ...form },
      sources: form.played
        ? [{ label: `Saved recent match history for ${team.name} (${form.played} finished matches)`, teamId: team.id, teamName: team.name }]
        : [],
    }
  }

  if (name === 'get_head_to_head') {
    const teamAName = requiredString(args, 'teamA')
    const teamBName = requiredString(args, 'teamB')
    if (!teamAName || !teamBName) return invalidToolInput('Provide both team names.')
    const [teamA, teamB] = await Promise.all([findTeam(teamAName), findTeam(teamBName)])
    if (!teamA || !teamB) {
      return { data: { message: 'One or both names do not match a team saved in Kipenga.' }, sources: [] }
    }
    if (teamA.id === teamB.id) return invalidToolInput('Choose two different teams.')

    const headToHead = await getHeadToHead(teamA.id, teamB.id, limit)
    return {
      data: { teamA: teamA.name, teamB: teamB.name, ...headToHead },
      sources: headToHead.played
        ? [{ label: `Saved head-to-head record for ${teamA.name} and ${teamB.name} (${headToHead.played} matches)` }]
        : [],
    }
  }

  if (name === 'search_saved_matches') {
    const teamName = requiredString(args, 'teamName')
    if (!teamName) return invalidToolInput('Provide at least one team name.')
    const teams = await findTeamsInText(teamName)
    if (teams.length === 0) {
      return { data: { message: `No saved Kipenga team matches "${teamName}".`, matches: [] }, sources: [] }
    }

    const matches = await prisma.match.findMany({
      where: {
        OR: teams.length > 1
          ? [
              { homeTeamId: teams[0].id, awayTeamId: teams[1].id },
              { homeTeamId: teams[1].id, awayTeamId: teams[0].id },
            ]
          : [{ homeTeamId: teams[0].id }, { awayTeamId: teams[0].id }],
      },
      orderBy: { matchDate: 'desc' },
      take: limit,
      select: {
        id: true,
        season: true,
        matchDate: true,
        status: true,
        homeGoals: true,
        awayGoals: true,
        homeTeam: { select: { name: true } },
        awayTeam: { select: { name: true } },
      },
    })
    return {
      data: { matches },
      sources: matches.length
        ? [{ label: `Saved match records for ${teams.map((team) => team.name).join(' and ')}` }]
        : [],
    }
  }

  if (name === 'search_var_incidents') {
    const teamName = requiredString(args, 'teamName')
    const keyword = requiredString(args, 'keyword')
    if (teamName === null || keyword === null) {
      return invalidToolInput('Use a team name or incident keyword, or an empty string for either.')
    }
    if (!teamName && !keyword) return invalidToolInput('Specify a team name or incident keyword.')
    const team = teamName ? await findTeam(teamName) : null
    if (teamName && !team) {
      return { data: { message: `No saved Kipenga team matches "${teamName}".`, incidents: [] }, sources: [] }
    }

    const clauses = [
      ...(keyword ? [{ detail: { contains: keyword, mode: 'insensitive' as const } }] : []),
      ...(team
        ? [
            { teamName: { contains: team.name, mode: 'insensitive' as const } },
            { fixture: { is: { homeTeam: { contains: team.name, mode: 'insensitive' as const } } } },
            { fixture: { is: { awayTeam: { contains: team.name, mode: 'insensitive' as const } } } },
          ]
        : []),
    ]
    const incidents = await prisma.varIncident.findMany({
      where: { OR: clauses },
      orderBy: [{ fixture: { kickoffAt: 'desc' } }, { minute: 'asc' }],
      take: limit,
      select: {
        minute: true,
        extra: true,
        teamName: true,
        detail: true,
        fixture: {
          select: {
            season: true,
            kickoffAt: true,
            homeTeam: true,
            awayTeam: true,
            homeGoals: true,
            awayGoals: true,
          },
        },
      },
    })
    return {
      data: {
        incidents,
        note: 'These are recorded provider event descriptions, not verified official VAR decisions.',
      },
      sources: incidents.length
        ? [{ label: `Recorded VAR event descriptions, not verified rulings (${incidents.length} shown)` }]
        : [],
    }
  }

  if (name === 'search_referee_matches') {
    const refereeName = requiredString(args, 'refereeName')
    if (!refereeName) return invalidToolInput('Provide a referee name.')
    const matches = await prisma.match.findMany({
      where: { referee: { contains: refereeName, mode: 'insensitive' } },
      orderBy: { matchDate: 'desc' },
      take: limit,
      select: {
        season: true,
        matchDate: true,
        referee: true,
        homeGoals: true,
        awayGoals: true,
        homeYellow: true,
        awayYellow: true,
        homeRed: true,
        awayRed: true,
        homeTeam: { select: { name: true } },
        awayTeam: { select: { name: true } },
      },
    })
    return {
      data: {
        matches,
        note: 'Match totals are factual records and do not establish bias or explain an individual decision.',
      },
      sources: matches.length
        ? [{ label: `Saved match records for referee ${refereeName} (${matches.length} shown)` }]
        : [],
    }
  }

  return invalidToolInput('This data lookup is not available.')
}
