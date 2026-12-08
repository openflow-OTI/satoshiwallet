// Ported from the Replit Express api-server (routes/bitcoin.ts): same providers, fallbacks,
// validation and error messages, rewritten for Web Request/Response.
export type BitcoinNetwork = "bitcoin" | "testnet";
type PriceProvider = {
  url: string;
  readUsd: (body: unknown) => number | undefined;
};

const REQUEST_TIMEOUT_MS = 7_000;
const mainnetAddress = /^(bc1[ac-hj-np-z02-9]{11,87}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})$/i;
const testnetAddress = /^(tb1[ac-hj-np-z02-9]{11,87}|[mn2][a-km-zA-HJ-NP-Z1-9]{25,34})$/i;

export function isNetwork(value: string): value is BitcoinNetwork {
  return value === "bitcoin" || value === "testnet";
}

export function isAddressForNetwork(address: string, network: BitcoinNetwork) {
  const trimmed = address.trim();
  const isBech32 = /^(bc1|tb1)/i.test(trimmed);
  if (
    isBech32 &&
    trimmed !== trimmed.toLowerCase() &&
    trimmed !== trimmed.toUpperCase()
  ) {
    return false;
  }
  return network === "bitcoin"
    ? mainnetAddress.test(trimmed)
    : testnetAddress.test(trimmed);
}

function chainApiBases(network: BitcoinNetwork) {
  return network === "testnet"
    ? ["https://mempool.space/testnet/api", "https://blockstream.info/testnet/api"]
    : ["https://mempool.space/api", "https://blockstream.info/api"];
}

export function jsonError(error: string, status = 400) {
  return Response.json({ error }, { status });
}

function providerError(status = 502) {
  return jsonError(
    "Bitcoin data could not be fetched from the available providers. Please try again.",
    status,
  );
}

export async function proxyChainRequest(network: BitcoinNetwork, path: string) {
  for (const base of chainApiBases(network)) {
    try {
      const upstream = await fetch(`${base}${path}`, {
        headers: { Accept: "application/json, text/plain" },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      const body = await upstream.text();
      if (upstream.ok || [400, 401, 403].includes(upstream.status)) {
        return new Response(body, {
          status: upstream.status,
          headers: {
            "Content-Type": upstream.headers.get("content-type") ?? "application/json",
          },
        });
      }
    } catch {
      // Try the next public provider before returning an error to the wallet.
    }
  }
  return providerError();
}

export async function fetchUsdPrice() {
  const providers: PriceProvider[] = [
    {
      url: "https://mempool.space/api/v1/prices",
      readUsd: (body) => {
        if (!body || typeof body !== "object") return undefined;
        const value = (body as { USD?: unknown }).USD;
        return typeof value === "number" ? value : undefined;
      },
    },
    {
      url: "https://api.coinbase.com/v2/prices/BTC-USD/spot",
      readUsd: (body) => {
        if (!body || typeof body !== "object") return undefined;
        const value = (body as { data?: { amount?: unknown } }).data?.amount;
        return typeof value === "string" ? Number(value) : undefined;
      },
    },
    {
      url: "https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd",
      readUsd: (body) => {
        if (!body || typeof body !== "object") return undefined;
        const value = (body as { bitcoin?: { usd?: unknown } }).bitcoin?.usd;
        return typeof value === "number" ? value : undefined;
      },
    },
  ];

  for (const provider of providers) {
    try {
      const upstream = await fetch(provider.url, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!upstream.ok) continue;
      const usd = provider.readUsd(await upstream.json());
      if (usd !== undefined && Number.isFinite(usd) && usd > 0) {
        return Response.json(
          { USD: usd },
          { headers: { "Cache-Control": "public, max-age=30" } },
        );
      }
    } catch {
      // Keep trying the next independent public price source.
    }
  }
  return providerError();
}

/** Sends a signed raw transaction to the public Bitcoin network and returns its txid. */
export async function broadcastRawTransaction(network: BitcoinNetwork, txHex: string) {
  for (const base of chainApiBases(network)) {
    try {
      const upstream = await fetch(`${base}/tx`, {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body: txHex,
        signal: AbortSignal.timeout(15_000),
      });
      const body = (await upstream.text()).trim();
      if (upstream.ok) return new Response(body, { headers: { "Content-Type": "text/plain" } });
      if (upstream.status === 400) {
        return jsonError(`The Bitcoin network rejected this transaction: ${body.slice(0, 200)}`);
      }
    } catch {
      // Try the next public provider.
    }
  }
  return providerError();
}

/** BTC/USD price at a past moment (unix seconds). Past prices never change, so responses are cached long. */
export async function fetchHistoricalUsdPrice(timestamp: number) {
  const day = new Date(timestamp * 1000).toISOString().slice(0, 10);
  const providers: PriceProvider[] = [
    {
      url: `https://mempool.space/api/v1/historical-price?currency=USD&timestamp=${timestamp}`,
      readUsd: (body) => {
        const prices = (body as { prices?: { USD?: unknown }[] } | null)?.prices;
        const value = Array.isArray(prices) ? prices[0]?.USD : undefined;
        return typeof value === "number" ? value : undefined;
      },
    },
    {
      url: `https://api.coinbase.com/v2/prices/BTC-USD/spot?date=${day}`,
      readUsd: (body) => {
        const value = (body as { data?: { amount?: unknown } } | null)?.data?.amount;
        return typeof value === "string" ? Number(value) : undefined;
      },
    },
  ];
  for (const provider of providers) {
    try {
      const upstream = await fetch(provider.url, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!upstream.ok) continue;
      const usd = provider.readUsd(await upstream.json());
      if (usd !== undefined && Number.isFinite(usd) && usd > 0) {
        return Response.json({ USD: usd }, { headers: { "Cache-Control": "public, max-age=86400" } });
      }
    } catch {
      // Try the next price source.
    }
  }
  return providerError();
}

export const CHART_RANGES = {
  "1D": { seconds: 86400, granularity: 300 },
  "7D": { seconds: 7 * 86400, granularity: 3600 },
  "1M": { seconds: 30 * 86400, granularity: 21600 },
  "1Y": { seconds: 365 * 86400, granularity: 86400 },
} as const;
export type ChartRange = keyof typeof CHART_RANGES;

/** Returns [unixSeconds, closeUsd] points, oldest first, from Coinbase candles (max 300 per request). */
export async function fetchPriceChart(range: ChartRange) {
  const { seconds, granularity } = CHART_RANGES[range];
  const end = Math.floor(Date.now() / 1000);
  const start = end - seconds;
  const step = granularity * 300;
  const windows: [number, number][] = [];
  for (let s = start; s < end; s += step) windows.push([s, Math.min(s + step, end)]);
  try {
    const results = await Promise.all(windows.map(async ([s, e]) => {
      const url = `https://api.exchange.coinbase.com/products/BTC-USD/candles?granularity=${granularity}&start=${new Date(s * 1000).toISOString()}&end=${new Date(e * 1000).toISOString()}`;
      const upstream = await fetch(url, { headers: { Accept: "application/json", "User-Agent": "satoshi-wallet" }, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
      if (!upstream.ok) throw new Error(String(upstream.status));
      return (await upstream.json()) as number[][];
    }));
    const seen = new Set<number>();
    const points = results.flat()
      .filter((c) => Array.isArray(c) && Number.isFinite(c[0]) && Number.isFinite(c[4]) && !seen.has(c[0]) && seen.add(c[0]))
      .map((c) => [c[0], c[4]] as [number, number])
      .sort((a, b) => a[0] - b[0]);
    if (points.length < 2) return providerError();
    return Response.json({ points }, { headers: { "Cache-Control": "public, max-age=120" } });
  } catch {
    return providerError();
  }
}
