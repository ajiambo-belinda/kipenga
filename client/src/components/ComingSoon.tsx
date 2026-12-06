import { Link } from 'react-router-dom'

type Props = {
  title: string
  summary: string
  willDo: string[]
  needs: string
}

export default function ComingSoon({ title, summary, willDo, needs }: Props) {
  return (
    <div className="max-w-3xl">
      <span className="rounded bg-ink/10 px-2 py-1 text-xs font-bold tracking-wide text-muted">
        COMING SOON
      </span>
      <h1 className="mb-0 mt-3">{title}</h1>
      <p className="text-lg text-muted">{summary}</p>

      <section className="mt-6 rounded-2xl border border-line bg-card p-5">
        <h2 className="m-0 text-lg">What it will do</h2>
        <ul className="mb-0 mt-3 list-disc space-y-1 pl-5">
          {willDo.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </section>

      <section className="mt-4 rounded-2xl border border-line bg-card p-5">
        <h2 className="m-0 text-lg">What it needs first</h2>
        <p className="mb-0 mt-2">{needs}</p>
      </section>

      <Link
        to="/app"
        className="mt-6 inline-block rounded-lg bg-chocolate px-4 py-2 text-sm font-bold text-page no-underline"
      >
        Back to Overview
      </Link>
    </div>
  )
}