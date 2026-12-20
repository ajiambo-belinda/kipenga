import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import TeamBadge from '../components/TeamBadge'
import { getJson, postJson } from '../lib/api'

type AskSource = { label: string; teamId?: number; teamName?: string }
type AskResponse = { answer: string; sources: AskSource[] }
type AskStatus = { configured: boolean; model: string }
type ChatMessage = {
  role: 'user' | 'assistant'
  content: string
  sources?: AskSource[]
}

const suggestedQuestions = [
  'Explain a VAR decision.',
  'Analyse a football match.',
  'Compare two teams.',
  "Evaluate a player's performance.",
  'Explain a football rule.',
  "Understand a referee's decision.",
]

export default function AskKipenga() {
  const [question, setQuestion] = useState('')
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const status = useQuery({
    queryKey: ['ask-kipenga-status'],
    queryFn: () => getJson<AskStatus>('/api/ask/status'),
    staleTime: 60_000,
  })

  async function sendQuestion(rawQuestion: string) {
    const cleanQuestion = rawQuestion.trim()
    if (!cleanQuestion || sending || !status.data?.configured) return

    const history = messages.slice(-8).map(({ role, content }) => ({ role, content }))
    setMessages((current) => [...current, { role: 'user', content: cleanQuestion }])
    setQuestion('')
    setError(null)
    setSending(true)

    try {
      const response = await postJson<AskResponse>('/api/ask', {
        question: cleanQuestion,
        history,
      })
      setMessages((current) => [
        ...current,
        { role: 'assistant', content: response.answer, sources: response.sources },
      ])
    } catch (requestError) {
      setMessages((current) => {
        const last = current[current.length - 1]
        return last?.role === 'user' && last.content === cleanQuestion ? current.slice(0, -1) : current
      })
      setQuestion(cleanQuestion)
      setError(requestError instanceof Error ? requestError.message : 'Ask Kipenga could not answer right now.')
    } finally {
      setSending(false)
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void sendQuestion(question)
  }

  return (
    <div className="space-y-6">
      <header className="rounded-2xl bg-night p-5 text-on-dark sm:p-7">
        <p className="m-0 text-xs font-bold uppercase tracking-[0.16em] text-ai">Kipenga · AI football assistant</p>
        <h1 className="mb-1 mt-2">Ask Kipenga</h1>
        <p className="m-0 max-w-2xl text-sm text-on-dark/75">
          Your football intelligence assistant for grounded match insights, teams, players, tactics and VAR decisions.
        </p>
      </header>

      <section className="overflow-hidden rounded-2xl border border-line bg-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
          <div>
            <h2 className="m-0 text-base">Your football assistant</h2>
            <p className="m-0 mt-1 text-xs text-muted">
              Ask naturally. Kipenga only uses approved lookups into saved football records.
            </p>
          </div>
          {status.isLoading && (
            <span className="rounded-full bg-page px-3 py-1.5 text-xs font-bold text-muted">Checking AI setup…</span>
          )}
          {status.data?.configured && (
            <span className="rounded-full bg-live/20 px-3 py-1.5 text-xs font-bold text-ink">
              OpenAI ready · {status.data.model}
            </span>
          )}
          {status.data && !status.data.configured && (
            <span className="rounded-full bg-accent/20 px-3 py-1.5 text-xs font-bold text-chocolate">
              Setup required
            </span>
          )}
        </div>

        {status.error && (
          <p role="alert" className="m-4 rounded-lg border border-line bg-page p-3 text-sm text-red-700 sm:mx-5">
            Could not check Ask Kipenga’s setup. {status.error instanceof Error ? status.error.message : 'Check that the server is running.'}
          </p>
        )}

        {status.data && !status.data.configured && (
          <div className="m-4 rounded-xl border border-accent/50 bg-page p-4 sm:m-5">
            <h3 className="m-0 text-base">Connect OpenAI to enable answers</h3>
            <p className="mb-0 mt-2 text-sm text-muted">
              Add <code>OPENAI_API_KEY</code> to <code>server/.env</code>, then restart the server. The key stays on the server and is never sent to the browser.
            </p>
          </div>
        )}

        <div
          aria-live="polite"
          aria-relevant="additions"
          className="max-h-[65vh] min-h-[28rem] space-y-4 overflow-y-auto p-4 sm:p-8"
        >
          {messages.length === 0 && (
            <div className="mx-auto max-w-4xl py-4 text-center sm:py-8">
              <div
                aria-hidden="true"
                className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-ai/15 font-display text-3xl font-bold text-ai"
              >
                K
              </div>
              <h3 className="m-0 font-display text-2xl font-bold">Welcome to Ask Kipenga.</h3>
              <p className="mx-auto mb-0 mt-3 max-w-2xl text-sm leading-6 text-muted sm:text-base">
                I&apos;m your football intelligence assistant. Ask me about matches, teams, players, tactics and VAR decisions.
              </p>
              <div className="mt-7 grid gap-3 text-left sm:grid-cols-2 xl:grid-cols-3">
                {suggestedQuestions.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    disabled={!status.data?.configured || sending}
                    onClick={() => void sendQuestion(suggestion)}
                    className="min-h-16 rounded-xl border border-line bg-card px-4 py-3 text-sm font-semibold text-ink transition hover:border-sidebar hover:bg-page disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
              <p className="mb-0 mt-5 text-xs leading-5 text-muted">
                Kipenga does not currently store player-performance stats, tactical tracking data or verified official VAR rulings. It will tell you when a fact is unavailable.
              </p>
            </div>
          )}

          {messages.map((message, index) => (
            <article
              key={`${message.role}-${index}`}
              className={`max-w-[95%] rounded-2xl p-4 sm:max-w-[85%] ${
                message.role === 'user'
                  ? 'ml-auto bg-sidebar text-on-dark'
                  : 'mr-auto border border-line bg-page text-ink'
              }`}
            >
              <p className={`m-0 text-[10px] font-extrabold uppercase tracking-wide ${
                message.role === 'user' ? 'text-live' : 'text-muted'
              }`}>
                {message.role === 'user' ? 'You' : 'Ask Kipenga'}
              </p>
              <p className="m-0 mt-2 whitespace-pre-wrap text-sm leading-6">{message.content}</p>
              {message.role === 'assistant' && message.sources && message.sources.length > 0 && (
                <div className="mt-4 border-t border-line pt-3">
                  <p className="m-0 text-[10px] font-extrabold uppercase tracking-wide text-muted">Saved data used</p>
                  <ul className="m-0 mt-2 list-none space-y-2 p-0">
                    {message.sources.map((source, sourceIndex) => (
                      <li key={`${source.label}-${sourceIndex}`} className="flex items-center gap-2 text-xs">
                        {source.teamId && source.teamName ? (
                          <Link
                            to={`/app/teams/${source.teamId}`}
                            className="inline-flex items-center gap-2 font-semibold text-sidebar underline"
                          >
                            <TeamBadge teamId={source.teamId} teamName={source.teamName} size="sm" />
                            {source.label}
                          </Link>
                        ) : (
                          <span className="font-semibold text-muted">{source.label}</span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </article>
          ))}

          {sending && (
            <div role="status" className="mr-auto rounded-2xl border border-line bg-page p-4 text-sm text-muted">
              Ask Kipenga is thinking…
            </div>
          )}
        </div>

        <form onSubmit={submit} className="border-t border-line bg-page p-4 sm:p-5">
          <label htmlFor="kipenga-question" className="mb-2 block text-sm font-bold">
            Your question
          </label>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <textarea
              id="kipenga-question"
              value={question}
              onChange={(event) => {
                setQuestion(event.target.value)
                setError(null)
              }}
              rows={2}
              placeholder="Ask about a match, team, player, tactic or VAR decision…"
              className="min-h-14 w-full resize-y rounded-xl border border-line bg-white px-3 py-2 text-sm text-ink"
              required
              maxLength={500}
              disabled={!status.data?.configured || sending}
            />
            <button
              type="submit"
              disabled={!question.trim() || !status.data?.configured || sending}
              className="shrink-0 rounded-xl bg-chocolate px-5 py-3 text-sm font-bold text-page disabled:cursor-not-allowed disabled:opacity-50"
            >
              {sending ? 'Thinking…' : 'Ask Kipenga'}
            </button>
          </div>
          <div className="mt-2 flex flex-wrap items-start justify-between gap-2">
            <p className="m-0 max-w-3xl text-xs text-muted">
              Your question, recent chat context and relevant records returned by Kipenga&apos;s limited backend lookups are sent to OpenAI. Avoid sensitive personal information; this chat is not saved by Kipenga.
            </p>
            <span className="text-xs text-muted">{question.length}/500</span>
          </div>
          {error && <p role="alert" className="mb-0 mt-3 text-sm text-red-700">{error}</p>}
        </form>

        {messages.length > 0 && (
          <div className="flex justify-end border-t border-line px-4 py-3 sm:px-5">
            <button
              type="button"
              onClick={() => {
                setMessages([])
                setError(null)
              }}
              disabled={sending}
              className="rounded-lg border border-line bg-card px-3 py-2 text-xs font-bold text-ink disabled:opacity-50"
            >
              Clear conversation
            </button>
          </div>
        )}
      </section>

      <p className="m-0 text-xs text-muted">
        Match coverage depends on the data saved in Kipenga. AI answers can be incomplete or mistaken; verify important information with official sources.
      </p>
    </div>
  )
}
