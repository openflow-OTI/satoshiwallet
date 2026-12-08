import { useEffect, useState, type PointerEvent } from 'react';

const RANGES = ['1D', '7D', '1M', '1Y'] as const;
type Range = (typeof RANGES)[number];
const W = 600, H = 260, PAD = 8;

const usd = (v: number) => v.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: v >= 1000 ? 0 : 2 });

export default function PriceChart() {
  const [range, setRange] = useState<Range>('7D');
  const [points, setPoints] = useState<[number, number][] | null>(null);
  const [error, setError] = useState('');
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    setPoints(null); setError(''); setHover(null);
    fetch(`/api/bitcoin/price-chart?range=${range}`)
      .then(async (r) => { const body = await r.json(); if (!r.ok) throw new Error(body.error); return body.points as [number, number][]; })
      .then((p) => { if (alive) setPoints(p); })
      .catch(() => { if (alive) setError('Price chart is unavailable right now. Please try again.'); });
    return () => { alive = false; };
  }, [range]);

  const prices = points?.map((p) => p[1]) ?? [];
  const min = Math.min(...prices), max = Math.max(...prices);
  const x = (i: number) => PAD + (i / Math.max(prices.length - 1, 1)) * (W - PAD * 2);
  const y = (v: number) => PAD + (1 - (v - min) / (max - min || 1)) * (H - PAD * 2);
  const line = prices.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
  const first = prices[0] ?? 0, last = prices[prices.length - 1] ?? 0;
  const change = first ? ((last - first) / first) * 100 : 0;
  const up = change >= 0;
  const color = up ? '#3ddc84' : '#ff6b6b';
  const shown = hover != null && points ? points[hover] : null;

  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    if (!prices.length) return;
    const box = e.currentTarget.getBoundingClientRect();
    const ratio = (e.clientX - box.left) / box.width;
    setHover(Math.max(0, Math.min(prices.length - 1, Math.round(ratio * (prices.length - 1)))));
  };

  return (
    <div className="price-chart">
      <div className="price-chart-head">
        <strong>{points ? usd(shown ? shown[1] : last) : '—'}</strong>
        {points && <span style={{ color }}>{up ? '▲' : '▼'} {Math.abs(change).toFixed(2)}% · {range}</span>}
        <em>{shown ? new Date(shown[0] * 1000).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: range === '1Y' ? undefined : 'short' }) : 'BTC / USD'}</em>
      </div>
      <div className="price-chart-plot">
        {error ? <p className="price-chart-msg">{error}</p> : !points ? <p className="price-chart-msg">Loading chart…</p> : (
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)} role="img" aria-label={`Bitcoin price chart, ${range}`}>
            <defs><linearGradient id="pc-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={color} stopOpacity=".28" /><stop offset="1" stopColor={color} stopOpacity="0" /></linearGradient></defs>
            <path d={`${line}L${x(prices.length - 1)},${H}L${x(0)},${H}Z`} fill="url(#pc-fill)" />
            <path d={line} fill="none" stroke={color} strokeWidth="2.2" vectorEffect="non-scaling-stroke" />
            {hover != null && <><line x1={x(hover)} x2={x(hover)} y1="0" y2={H} stroke="#5d6b5c" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" /><circle cx={x(hover)} cy={y(prices[hover])} r="5" fill={color} /></>}
          </svg>
        )}
      </div>
      {points && <div className="price-chart-range"><span>Low {usd(min)}</span><span>High {usd(max)}</span></div>}
      <div className="price-chart-tabs" role="tablist">
        {RANGES.map((r) => <button key={r} type="button" role="tab" aria-selected={r === range} className={r === range ? 'active' : ''} onClick={() => setRange(r)}>{r}</button>)}
      </div>
    </div>
  );
}
