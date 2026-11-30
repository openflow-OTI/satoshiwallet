export type WalletNetwork = 'bitcoin' | 'testnet';
export const TRANSACTIONS_PER_PAGE = 50;
export const OLDER_TRANSACTIONS_PER_PAGE = 25;

export type ChainTransaction = {
  txid: string;
  timestamp: number | null;
  direction: 'in' | 'out';
  amountSats: number;
  feeSats: number;
  confirmations: number;
  status: 'Confirmed' | 'Pending';
  counterparty: string;
};

type AddressStats = {
  chain_stats: {
    funded_txo_sum: number;
    spent_txo_sum: number;
    tx_count?: number;
  };
  mempool_stats: {
    funded_txo_sum: number;
    spent_txo_sum: number;
    tx_count?: number;
  };
};

type MempoolTransaction = {
  txid: string;
  fee: number;
  vin: Array<{ prevout?: { scriptpubkey_address?: string; value?: number } }>;
  vout: Array<{ scriptpubkey_address?: string; value: number }>;
  status: { confirmed: boolean; block_time?: number; block_height?: number };
};

const apiBase = (network: WalletNetwork) => `/api/bitcoin/${network}`;

async function fetchWithTimeout(url: string, init?: RequestInit) {
  try {
    return await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'TimeoutError') {
      throw new Error('Bitcoin data request timed out. Check your connection and try again.');
    }
    if (error instanceof TypeError) {
      throw new Error('Could not reach the Bitcoin data provider. Check your connection and try again.');
    }
    throw error;
  }
}

async function getJson<T>(url: string): Promise<T> {
  const response = await fetchWithTimeout(url, { headers: { Accept: 'application/json' } });
  if (!response.ok) {
    const details = await response.clone().json().catch(() => null) as
      | { error?: unknown }
      | null;
    if (details && typeof details.error === 'string') {
      throw new Error(details.error);
    }
    if (response.status === 429) throw new Error('Bitcoin data provider is busy. Try syncing again shortly.');
    if (response.status === 404) throw new Error('This address was not found by the Bitcoin data provider.');
    throw new Error(`Bitcoin data request failed (${response.status}).`);
  }
  return response.json() as Promise<T>;
}

export async function fetchAddressBalance(address: string, network: WalletNetwork) {
  const stats = await getJson<AddressStats>(
    `${apiBase(network)}/address/${encodeURIComponent(address)}`,
  );
  const confirmed =
    stats.chain_stats.funded_txo_sum - stats.chain_stats.spent_txo_sum;
  const unconfirmed =
    stats.mempool_stats.funded_txo_sum - stats.mempool_stats.spent_txo_sum;
  const transactionCount = typeof stats.chain_stats.tx_count === 'number'
    ? stats.chain_stats.tx_count + (stats.mempool_stats.tx_count ?? 0)
    : null;
  return { balanceSats: confirmed, pendingSats: unconfirmed, transactionCount };
}

function shortAddress(value: string) {
  return value.length > 22 ? `${value.slice(0, 9)}…${value.slice(-8)}` : value;
}

function normalizeTransaction(
  tx: MempoolTransaction,
  address: string,
  tipHeight: number,
): ChainTransaction {
  const received = tx.vout
    .filter((output) => output.scriptpubkey_address === address)
    .reduce((sum, output) => sum + output.value, 0);
  const spent = tx.vin
    .filter((input) => input.prevout?.scriptpubkey_address === address)
    .reduce((sum, input) => sum + (input.prevout?.value ?? 0), 0);
  const incoming = received > spent;
  const counterparties = incoming
    ? tx.vin.map((input) => input.prevout?.scriptpubkey_address).filter(Boolean)
    : tx.vout.map((output) => output.scriptpubkey_address).filter(Boolean);
  const counterparty = counterparties.find((item) => item !== address) ?? '';
  const blockHeight = tx.status.block_height;

  return {
    txid: tx.txid,
    timestamp: tx.status.confirmed && tx.status.block_time
      ? tx.status.block_time * 1000
      : null,
    direction: incoming ? 'in' : 'out',
    amountSats: Math.abs(received - spent),
    feeSats: tx.fee,
    confirmations:
      tx.status.confirmed && blockHeight
        ? Math.max(1, tipHeight - blockHeight + 1)
        : 0,
    status: tx.status.confirmed ? 'Confirmed' : 'Pending',
    counterparty: counterparty ? shortAddress(counterparty) : 'Multiple addresses',
  };
}

export async function fetchTransactionPage(
  address: string,
  network: WalletNetwork,
  tipHeight: number,
  afterTxid?: string,
) {
  const suffix = afterTxid
    ? `/txs/chain/${encodeURIComponent(afterTxid)}`
    : '/txs';
  const raw = await getJson<MempoolTransaction[]>(
    `${apiBase(network)}/address/${encodeURIComponent(address)}${suffix}`,
  );
  return raw.map((tx) => normalizeTransaction(tx, address, tipHeight));
}

export async function fetchMarketPriceUsd() {
  const prices = await getJson<{ USD?: number }>(
    '/api/bitcoin/prices',
  );
  if (!prices.USD || !Number.isFinite(prices.USD)) {
    throw new Error('The Bitcoin USD price is not available right now.');
  }
  return prices.USD;
}

/** USD price of 1 BTC at a past unix time (seconds). */
export async function fetchHistoricalPriceUsd(timestamp: number) {
  const prices = await getJson<{ USD?: number }>(
    `/api/bitcoin/historical-price?timestamp=${Math.floor(timestamp)}`,
  );
  if (!prices.USD || !Number.isFinite(prices.USD)) {
    throw new Error('The historical Bitcoin price is not available right now.');
  }
  return prices.USD;
}

export async function fetchTipHeight(network: WalletNetwork) {
  const response = await fetchWithTimeout(`${apiBase(network)}/blocks/tip/height`);
  if (!response.ok) {
    const details = await response.clone().json().catch(() => null) as
      | { error?: unknown }
      | null;
    throw new Error(
      details && typeof details.error === 'string'
        ? details.error
        : 'Unable to read the latest Bitcoin block.',
    );
  }
  const height = Number((await response.text()).trim());
  if (!Number.isSafeInteger(height) || height <= 0) {
    throw new Error('The Bitcoin block-height response was invalid.');
  }
  return height;
}

export type FeeEstimates = {
  fastestFee: number;
  halfHourFee: number;
  hourFee: number;
  economyFee: number;
};

export async function fetchFeeEstimates(network: WalletNetwork) {
  return getJson<FeeEstimates>(`${apiBase(network)}/v1/fees/recommended`);
}

export function isValidBitcoinAddress(value: string, network: WalletNetwork) {
  const address = value.trim();
  const isBech32 = /^(bc1|tb1)/i.test(address);
  const mixedCase = address !== address.toLowerCase() && address !== address.toUpperCase();
  if (isBech32 && mixedCase) return false;
  const isMainnet = /^(bc1[ac-hj-np-z02-9]{11,87}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})$/i.test(address);
  const isTestnet = /^(tb1[ac-hj-np-z02-9]{11,87}|[mn2][a-km-zA-HJ-NP-Z1-9]{25,34})$/i.test(address);
  return network === 'bitcoin' ? isMainnet : isTestnet;
}
