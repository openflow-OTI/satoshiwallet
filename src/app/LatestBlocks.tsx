import { useEffect, useState } from 'react';

type Block = { id: string; height: number; timestamp: number; tx_count: number; size: number };
type Fees = { fastestFee: number; halfHourFee: number; economyFee: number } | null;

function ago(ts: number) {
  const m = Math.max(0, Math.round((Date.now() / 1000 - ts) / 60));
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.floor(m / 60)} h ${m % 60} min ago`;
}

export default function LatestBlocks({ network, fees }: { network: string; fees: Fees }) {
  const [blocks, setBlocks] = useState<Block[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    fetch(`/api/bitcoin/${network}/blocks`)
      .then(async (r) => { if (!r.ok) throw new Error(); return (await r.json()) as Block[]; })
      .then((b) => { if (alive) setBlocks(b.slice(0, 8)); })
      .catch(() => { if (alive) setError('Block details are unavailable right now. Please try again.'); });
    return () => { alive = false; };
  }, [network]);

  return (
    <div className="detail-sheet">
      {fees && <div className="detail-grid">
        <div><span>Fast fee</span><strong>{fees.fastestFee} sat/vB</strong></div>
        <div><span>Normal fee</span><strong>{fees.halfHourFee} sat/vB</strong></div>
        <div><span>Slow fee</span><strong>{fees.economyFee} sat/vB</strong></div>
      </div>}
      <h3 className="detail-title">Recent blocks</h3>
      {error ? <p className="price-chart-msg">{error}</p> : !blocks ? <p className="price-chart-msg">Loading blocks…</p> : (
        <div className="detail-list">
          {blocks.map((b) => (
            <a key={b.id} className="detail-row" href={`https://mempool.space/${network === 'testnet' ? 'testnet/' : ''}block/${b.id}`} target="_blank" rel="noreferrer">
              <div><strong>#{b.height.toLocaleString()}</strong><em>{ago(b.timestamp)}</em></div>
              <div className="detail-right"><strong>{b.tx_count.toLocaleString()} txs</strong><em>{(b.size / 1e6).toFixed(2)} MB</em></div>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
