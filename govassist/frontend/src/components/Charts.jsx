export function StatCard({ label, value, sub, accent }) {
  return (
    <div className={`stat ${accent || ''}`}>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  )
}

export function HBars({ data, labelKey = 'label', valueKey = 'count', color = 'var(--navy)', empty = 'No data yet' }) {
  if (!data?.length) return <div className="muted small pad">{empty}</div>
  const max = Math.max(...data.map((d) => d[valueKey]), 1)
  const total = data.reduce((a, d) => a + d[valueKey], 0) || 1
  return (
    <div className="hbars">
      {data.map((d, i) => (
        <div className="hbar" key={i}>
          <div className="hbar-label" title={d[labelKey]}>
            {d[labelKey]}
          </div>
          <div className="hbar-track">
            <div className="hbar-fill" style={{ width: `${(d[valueKey] / max) * 100}%`, background: color }} />
          </div>
          <div className="hbar-val">
            {d[valueKey]} <span className="muted">({Math.round((d[valueKey] / total) * 100)}%)</span>
          </div>
        </div>
      ))}
    </div>
  )
}

export function Columns({ data, labelKey, valueKey = 'count', formatLabel = (x) => x, height = 180, color = 'var(--saffron)', every = 1 }) {
  const max = Math.max(...data.map((d) => d[valueKey]), 1)
  const w = 100 / data.length
  return (
    <div className="columns" style={{ height: height + 28 }}>
      <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" style={{ height }}>
        {[0.25, 0.5, 0.75, 1].map((g) => (
          <line key={g} x1="0" x2="100" y1={height - g * height} y2={height - g * height} stroke="var(--line)" strokeWidth="0.3" vectorEffect="non-scaling-stroke" />
        ))}
        {data.map((d, i) => {
          const h = (d[valueKey] / max) * (height - 6)
          return (
            <rect key={i} x={i * w + w * 0.18} width={w * 0.64} y={height - h} height={Math.max(h, d[valueKey] ? 1 : 0)} fill={color} rx="0.6">
              <title>
                {formatLabel(d[labelKey])}: {d[valueKey]}
              </title>
            </rect>
          )
        })}
      </svg>
      <div className="col-labels">
        {data.map((d, i) => (
          <span key={i} style={{ width: `${w}%` }}>
            {i % every === 0 ? formatLabel(d[labelKey]) : ''}
          </span>
        ))}
      </div>
      <div className="col-max">max {max}</div>
    </div>
  )
}
