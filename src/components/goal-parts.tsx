export function ProgressRing({ value, color, size = 64 }: { value: number; color: string; size?: number }) {
  const stroke = size / 11;
  const radius = (size - stroke) / 2;
  const length = 2 * Math.PI * radius;
  return (
    <span className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg aria-hidden width={size} height={size} className="absolute inset-0 -rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="var(--muted)" strokeWidth={stroke} />
        {value > 0 && <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${(value / 100) * length} ${length}`} />}
      </svg>
      <span className="font-num font-semibold" style={{ fontSize: Math.max(11, size / 4.6) }}>{value}%</span>
    </span>
  );
}

export function ProgressBar({ title, value, color }: { title: string; value: number; color: string }) {
  return (
    <div role="progressbar" aria-label={`Progress of ${title}`} aria-valuenow={value} aria-valuemin={0} aria-valuemax={100} className="h-1.5 overflow-hidden rounded-full bg-muted">
      <div className="h-full rounded-full" style={{ width: `${value}%`, background: color }} />
    </div>
  );
}
