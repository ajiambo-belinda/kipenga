import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useMutation } from '@tanstack/react-query'
import ChartCard from '../components/ChartCard'
import { postJson } from '../lib/api'

type FormMatch = {
  id: number
  matchDate: string
  isHome: boolean
  opponent: string
  gf: number
  ga: number
  result: 'W' | 'D' | 'L'
}
type RecentForm = {
  played: number
  wins: number
  draws: number
  losses: number
  goalsFor: number
  goalsAgainst: number
  points: number
  matches: FormMatch[]
}
type AskResponse =
  | { kind: 'recent_matches'; team: { id: number; name: string }; limit: number; form: RecentForm }
  | { kind: 'unsupported' | 'team_not_found'; message: string }

function formatDate(value: string) {
  return new Date(value).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

export default function AskKipenga() {
  const [question, setQuestion] = useState('')

  const answer = useMutation({
    mutationFn: (value: string) => postJson<AskResponse>('/api/ask', { question: value }),
  })
  const recentAnswer = answer.data?.kind === 'recent_matches' ? answer.data : undefined

  function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    answer.mutate(question.trim())
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="mb-1">Ask Kipenga</h1>
        <p className="m-0 text-sm text-muted">
          Ask for a team’s recent results. Answers use finished matches currently saved in Kipenga.
        </p>
      </header>

      <ChartCard title="Ask about recent results" subtitle="Try “What were Arsenal’s last 5 matches?”">
        <form onSubmit={ask} className="space-y-3">
          <label htmlFor="kipenga-question" className="block text-sm font-semibold">
            Your question
          </label>
          <textarea
            id="kipenga-question"
            value={question}
            onChange={(event) => {
              setQuestion(event.target.value)
              answer.reset()
            }}
            rows={3}
            placeholder="e.g. Show Arsenal's last 5 matches"
            className="w-full rounded-lg border border-line bg-white px-3 py-2 text-ink"
            required
            maxLength={500}
          />
          <button
            type="submit"
            disabled={answer.isPending}
            className="rounded-lg bg-chocolate px-4 py-2 text-sm font-bold text-page disabled:cursor-not-allowed disabled:opacity-60"
          >
            {answer.isPending ? 'Checking saved results…' : 'Get recent results'}
          </button>
        </form>

        {answer.isError && (
          <p role="alert" className="mb-0 mt-4 text-sm text-red-700">
            {answer.error instanceof Error ? answer.error.message : 'Could not fetch recent results.'}
          </p>
        )}
        {answer.data && answer.data.kind !== 'recent_matches' && (
          <p role="status" className="mb-0 mt-4 text-sm text-muted">{answer.data.message}</p>
        )}
      </ChartCard>

      {recentAnswer && (
        <ChartCard
          title={`Recent results: ${recentAnswer.team.name}`}
          subtitle={`Newest finished matches first (up to ${recentAnswer.limit})`}
        >
          {recentAnswer.form.played === 0 && (
            <p className="text-sm text-muted">
              No finished matches for {recentAnswer.team.name} are currently saved in Kipenga.
            </p>
          )}
          {recentAnswer.form.played > 0 && (
            <>
              <p className="mt-0 text-sm">
                {recentAnswer.team.name}: {recentAnswer.form.wins} wins, {recentAnswer.form.draws} draws,{' '}
                {recentAnswer.form.losses} losses; {recentAnswer.form.goalsFor} goals for,{' '}
                {recentAnswer.form.goalsAgainst} against, {recentAnswer.form.points} points.
              </p>
              <div className="overflow-x-auto">
                <table className="m-0 w-full border-0">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Opponent</th>
                      <th>Venue</th>
                      <th>Score</th>
                      <th>Result</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recentAnswer.form.matches.map((match) => (
                      <tr key={match.id}>
                        <td>{formatDate(match.matchDate)}</td>
                        <td className="font-semibold">{match.opponent}</td>
                        <td>{match.isHome ? 'Home' : 'Away'}</td>
                        <td className="font-display font-bold">{match.gf}–{match.ga}</td>
                        <td className="font-bold">{match.result}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Link
                to={`/app/teams/${recentAnswer.team.id}`}
                className="mt-4 inline-block text-sm font-semibold text-sidebar underline"
              >
                View {recentAnswer.team.name}’s team page
              </Link>
            </>
          )}
          <p className="mb-0 mt-4 text-xs text-muted">
            Results reflect the match history saved in Kipenga; coverage depends on the latest server sync.
          </p>
        </ChartCard>
      )}
    </div>
  )
}
