type Season = { season: string; home: number; draw: number; away: number; played: number }

export default function ResultsChart({ data }: { data: Season[] }) {
  if (data.length === 0) return <p className="text-sm text-muted">No season results available.</p>

  const W = 600
  const H = 300
  const left = 44
  const right = 12
  const top = 16
  const bottom = 42
  const plotH = H - top - bottom
  const plotW = W - left - right
  const slot = plotW / data.length
  const ticks = [0, 25, 50, 75, 100]

  return (
    <div className="space-y-2">
      <div className="overflow-x-auto">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label="Premier League outcomes by season as a percentage of finished matches"
          className="min-w-[34rem] w-full"
        >
          {ticks.map((tick) => {
            const y = top + ((100 - tick) / 100) * plotH
            return (
              <g key={tick}>
                <line x1={left} x2={W - right} y1={y} y2={y} className="stroke-line" />
                <text x={left - 8} y={y + 4} textAnchor="end" fontSize="12" className="fill-muted">
                  {tick}%
                </text>
              </g>
            )
          })}
          {data.map((s, i) => {
            const total = s.home + s.draw + s.away || 1
            const awayH = (s.away / total) * plotH
            const drawH = (s.draw / total) * plotH
            const homeH = (s.home / total) * plotH
            const x = left + i * slot + slot * 0.15
            const w = slot * 0.7
            return (
              <g key={s.season}>
                <rect x={x} y={top} width={w} height={awayH} className="fill-sidebar" />
                <rect x={x} y={top + awayH} width={w} height={drawH} className="fill-accent" />
                <rect x={x} y={top + awayH + drawH} width={w} height={homeH} className="fill-purple" />
                <text x={x + w / 2} y={H - 13} textAnchor="middle" fontSize="12" className="fill-muted">
                  {s.season.slice(2)}
                </text>
                <title>
                  {`${s.season}: ${s.home} home wins, ${s.draw} draws, ${s.away} away wins; ${s.played} finished matches`}
                </title>
              </g>
            )
          })}
        </svg>
      </div>
      <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-2 p-0 text-xs text-ink">
        <li><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-purple" />Home wins</li>
        <li><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-accent" />Draws</li>
        <li><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-sidebar" />Away wins</li>
      </ul>
    </div>
  )
}