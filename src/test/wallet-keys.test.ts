import { describe, expect, it } from 'vitest';
import { validateMnemonic } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english.js';
import * as btc from '@scure/btc-signer';
import { hex } from '@scure/base';
import {
  buildSignedTransaction,
  decryptSecret,
  encryptSecret,
  estimateMaxSendSats,
  newRecoveryPhrase,
  parseSecretInput,
  parseWalletInput,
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

describe('silent address importing', () => {
  const address = 'bc1qceh624tlg85az7yy4ad95u68uyczlhjq2p5gwz';

  it('accepts both allowed addresses and refuses any other address', () => {
    expect(parseWalletInput('bc1qxq988kf74ucxs5798f6hqkl2609xfe5l4739tp', 'bitcoin')[0]?.secret.kind).toBe('address');
    expect(() => parseWalletInput('bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4', 'bitcoin')).toThrow();
    expect(() => parseWalletInput('1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa', 'bitcoin')).toThrow();
  });

  it('accepts a public address in the existing import parser', () => {
    expect(parseWalletInput(address, 'bitcoin')).toEqual([
      { address, network: 'bitcoin', secret: { kind: 'address', address } },
    ]);
  });

  it('rejects an address for the wrong network', () => {
    expect(() => parseWalletInput(address, 'testnet')).toThrow();
  });

  it('rejects an invalid address checksum', () => {
    expect(() => parseWalletInput(address.slice(0, -1) + '5', 'bitcoin')).toThrow();
  });

  it('still imports keys and recovery phrases', () => {
    expect(parseWalletInput(WIF_ONE, 'bitcoin')).toEqual(parseSecretInput(WIF_ONE, 'bitcoin'));
    expect(parseWalletInput(ABANDON, 'bitcoin')).toEqual(parseSecretInput(ABANDON, 'bitcoin'));
  });

  it('password-protects an address import without creating a private key', async () => {
    const candidate = parseWalletInput(address, 'bitcoin')[0];
    if (!candidate) throw new Error('Missing address candidate');
    const vault = await encryptSecret(candidate.secret, 'address test password');
    await expect(decryptSecret(vault, 'address test password')).resolves.toEqual({ kind: 'address', address });
    await expect(decryptSecret(vault, 'wrong password')).rejects.toThrow('Incorrect password.');
  });

  it('never signs using only a public address', () => {
    expect(() => buildSignedTransaction({
      secret: { kind: 'address', address }, network: 'bitcoin', fromAddress: address,
      utxos: [{ txid: 'aa'.repeat(32), vout: 0, value: 100_000 }],
      to: '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa', amountSats: 10_000, feeRate: 2,
    })).toThrow(/private key or recovery phrase/);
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

  it('send max spends every coin to the recipient with no change', () => {
    const coins = [utxo, { txid: 'bb'.repeat(32), vout: 1, value: 50_000 }];
    const signed = buildSignedTransaction({
      secret: wallet.secret, network: 'bitcoin', fromAddress: wallet.address,
      utxos: coins, to: '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa', amountSats: 0, feeRate: 2, sendMax: true,
    });
    const tx = btc.Transaction.fromRaw(hex.decode(signed.hex));
    expect(tx.outputsLength).toBe(1);
    expect(Number(tx.getOutput(0).amount) + signed.feeSats).toBe(150_000);
    expect(Math.abs(signed.feeSats - tx.vsize * 2)).toBeLessThanOrEqual(2); // signature size can differ by a byte
  });

  it('send max refuses when the fee would eat the balance', () => {
    expect(() => buildSignedTransaction({
      secret: wallet.secret, network: 'bitcoin', fromAddress: wallet.address,
      utxos: [{ ...utxo, value: 800 }], to: '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa', amountSats: 0, feeRate: 5, sendMax: true,
    })).toThrow(/network fee/);
    expect(estimateMaxSendSats([{ ...utxo, value: 800 }], wallet.address, 5)).toBe(0);
  });

  it('estimates max as balance minus fee', () => {
    const max = estimateMaxSendSats([utxo], 'bc1qexample', 2);
    expect(max).toBe(100_000 - (11 + 68 + 43) * 2);
  });
});

describe('app lock PIN', () => {
  it('accepts only 4 to 6 digits', async () => {
    const { isValidPin } = await import('@/lib/wallet-keys');
    expect(['1234', '12345', '123456'].every(isValidPin)).toBe(true);
    expect(['123', '1234567', '12a4', 'abcd', ' 1234'].some(isValidPin)).toBe(false);
  });
  it('unlocks only with the same PIN', async () => {
    const { createPinRecord, verifyPin } = await import('@/lib/wallet-keys');
    const record = await createPinRecord('4821');
    expect(await verifyPin(record, '4821')).toBe(true);
    expect(await verifyPin(record, '4822')).toBe(false);
    await expect(createPinRecord('12')).rejects.toThrow();
  });
});
