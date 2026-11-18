// Network calls used for sending: spendable coins and broadcasting a signed transaction.
import type { Utxo, WalletNetwork } from '@/lib/wallet-keys';

async function readError(response: Response, fallback: string) {
  const details = (await response.clone().json().catch(() => null)) as { error?: unknown } | null;
  return details && typeof details.error === 'string' ? details.error : fallback;
}

export async function fetchUtxos(address: string, network: WalletNetwork): Promise<Utxo[]> {
  const response = await fetch(`/api/bitcoin/${network}/address/${encodeURIComponent(address)}/utxo`, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(await readError(response, 'Could not load this wallet’s spendable bitcoin.'));
  const raw = (await response.json()) as Array<{ txid: string; vout: number; value: number }>;
  return raw.map(({ txid, vout, value }) => ({ txid, vout, value }));
}

export async function broadcastTransaction(txHex: string, network: WalletNetwork): Promise<string> {
  const response = await fetch(`/api/bitcoin/${network}/tx`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },
    body: txHex,
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(await readError(response, 'The transaction could not be sent. Please try again.'));
  const txid = (await response.text()).trim();
  if (!/^[0-9a-f]{64}$/i.test(txid)) throw new Error('The network did not confirm the transaction was received.');
  return txid;
}
