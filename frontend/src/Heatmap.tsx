type Day = { date: string; attempts: number }

/** Attempts per day: one column per week, Monday on top. */
export default function Heatmap({ daily, label }: { daily: Day[]; label: string }) {
  const days = daily.slice(-84)
  if (days.length === 0) return null
  const offset = (new Date(`${days[0].date}T00:00:00`).getDay() + 6) % 7
  return (
    <div className="heatmap" role="img" aria-label={label}>
      {days.map((day, index) => (
        <span
          key={day.date}
          aria-hidden="true"
          title={`${day.date}: ${day.attempts}`}
          data-level={day.attempts === 0 ? 0 : day.attempts < 4 ? 1 : day.attempts < 8 ? 2 : 3}
          style={index === 0 ? { gridRowStart: offset + 1 } : undefined}
        />
      ))}
    </div>
  )
}
