import { describe, expect, it } from 'vitest';
import { validateMnemonic } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english.js';
import * as btc from '@scure/btc-signer';
import { hex } from '@scure/base';
import {
  buildSignedTransaction,
  decryptSecret,
  encryptSecret,
  newRecoveryPhrase,
  parseSecretInput,
} from '@/lib/wallet-keys';

const ABANDON = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';
const WIF_ONE = 'KwDiBf89QgGbjEhKnhXJuH7LrciVrZi3qYjgd9M7rFU73sVHnoWn'; // private key = 1

describe('create wallet', () => {
  it('makes a valid 12-word recovery phrase', () => {
    const phrase = newRecoveryPhrase();
    expect(phrase.split(' ')).toHaveLength(12);
    expect(validateMnemonic(phrase, wordlist)).toBe(true);
  });
});

describe('import wallet', () => {
  it('derives the standard native SegWit address first from a 12-word phrase', () => {
    const candidates = parseSecretInput(ABANDON, 'bitcoin');
    expect(candidates.map((c) => c.address)).toEqual([
      'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu',
      '37VucYSaXLCAsxYyAPfbSi9eh4iEcbShgf',
      '1LqBGSKuX5yYUonjxT5qGfpUsXKYYWeabA',
    ]);
  });

  it('accepts a 24-word phrase', () => {
    const phrase24 = Array(23).fill('abandon').join(' ') + ' art';
    expect(parseSecretInput(phrase24, 'bitcoin')[0]?.address).toMatch(/^bc1q/);
  });

  it('rejects phrases that are not 12 or 24 words', () => {
    expect(() => parseSecretInput('abandon abandon abandon', 'bitcoin')).toThrow(/12 or 24 words/);
  });

  it('derives addresses from a WIF private key', () => {
    const candidates = parseSecretInput(WIF_ONE, 'bitcoin');
    expect(candidates[0]?.address).toBe('bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4');
    expect(candidates[2]?.address).toBe('1BgGZ9tcN4rm9KBzDn7KprQz87SZ26SAMH');
  });

  it('rejects a Bitcoin address pasted instead of a key', () => {
    expect(() => parseSecretInput('1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa', 'bitcoin')).toThrow();
  });
});

describe('password protection', () => {
  it('unlocks only with the right password', async () => {
    const secret = parseSecretInput(ABANDON, 'bitcoin')[0]!.secret;
    const vault = await encryptSecret(secret, 'correct horse');
    expect(vault.data).not.toContain('abandon');
    await expect(decryptSecret(vault, 'correct horse')).resolves.toEqual(secret);
    await expect(decryptSecret(vault, 'wrong password')).rejects.toThrow('Incorrect password.');
  });
});

describe('send', () => {
  const wallet = parseSecretInput(WIF_ONE, 'bitcoin')[0]!;
  const utxo = { txid: 'aa'.repeat(32), vout: 0, value: 100_000 };

  it('signs a payment with change back to the wallet', () => {
    const signed = buildSignedTransaction({
      secret: wallet.secret, network: 'bitcoin', fromAddress: wallet.address,
      utxos: [utxo], to: '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa', amountSats: 10_000, feeRate: 2,
    });
    const tx = btc.Transaction.fromRaw(hex.decode(signed.hex));
    const amounts = Array.from({ length: tx.outputsLength }, (_, i) => tx.getOutput(i).amount);
    expect(amounts).toContain(10_000n);
    expect(signed.feeSats).toBeGreaterThan(0);
    expect(Number(amounts.reduce((a, b) => a! + b!, 0n)) + signed.feeSats).toBe(100_000);
  });

  it('signs from a wrapped SegWit (3…) address too', () => {
    const wrapped = parseSecretInput(WIF_ONE, 'bitcoin')[1]!;
    const signed = buildSignedTransaction({
      secret: wrapped.secret, network: 'bitcoin', fromAddress: wrapped.address,
      utxos: [utxo], to: 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu', amountSats: 20_000, feeRate: 3,
    });
    expect(signed.txid).toMatch(/^[0-9a-f]{64}$/);
  });

  it('refuses to send more than the balance', () => {
    expect(() => buildSignedTransaction({
      secret: wallet.secret, network: 'bitcoin', fromAddress: wallet.address,
      utxos: [utxo], to: '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa', amountSats: 100_000, feeRate: 2,
    })).toThrow(/Not enough bitcoin/);
  });
});
