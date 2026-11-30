// Key handling for Satoshi Wallet: create/import keys, encrypt them with the user's password,
// and sign transactions. Everything here runs in the browser; secrets never leave the device.
import { HDKey } from '@scure/bip32';
import { generateMnemonic, mnemonicToSeedSync, validateMnemonic } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english.js';
import { base64, createBase58check, hex } from '@scure/base';
import { sha256 } from '@noble/hashes/sha2.js';
import * as btc from '@scure/btc-signer';
import { pubECDSA } from '@scure/btc-signer/utils.js';

export type WalletNetwork = 'bitcoin' | 'testnet';
export type ScriptType = 'p2wpkh' | 'p2sh-p2wpkh' | 'p2pkh';
export type WalletSecret =
  | { kind: 'address'; address: string }
  | { kind: 'mnemonic'; phrase: string; path: string; scriptType: ScriptType }
  | { kind: 'wif'; wif: string; scriptType: ScriptType };
export type EncryptedSecret = { v: 1; salt: string; iv: string; data: string; iterations: number };
export type KeyCandidate = { address: string; network: WalletNetwork; secret: WalletSecret };
export type Utxo = { txid: string; vout: number; value: number };

const PBKDF2_ITERATIONS = 310_000;
const base58check = createBase58check(sha256);

function btcNetwork(network: WalletNetwork) {
  return network === 'testnet' ? btc.TEST_NETWORK : btc.NETWORK;
}

function paymentFor(publicKey: Uint8Array, scriptType: ScriptType, network: WalletNetwork) {
  const net = btcNetwork(network);
  if (scriptType === 'p2sh-p2wpkh') return btc.p2sh(btc.p2wpkh(publicKey, net), net);
  if (scriptType === 'p2pkh') return btc.p2pkh(publicKey, net);
  return btc.p2wpkh(publicKey, net);
}

function normalizePhrase(value: string) {
  return value.trim().toLowerCase().split(/\s+/).filter(Boolean).join(' ');
}

/** Generates a new 12-word (128-bit) BIP39 recovery phrase. */
export function newRecoveryPhrase() {
  return generateMnemonic(wordlist, 128);
}

function mnemonicCandidates(phrase: string, network: WalletNetwork): KeyCandidate[] {
  const root = HDKey.fromMasterSeed(mnemonicToSeedSync(phrase));
  const coin = network === 'testnet' ? 1 : 0;
  const layouts: Array<[number, ScriptType]> = [[84, 'p2wpkh'], [49, 'p2sh-p2wpkh'], [44, 'p2pkh']];
  return layouts.map(([purpose, scriptType]) => {
    const path = `m/${purpose}'/${coin}'/0'/0/0`;
    const node = root.derive(path);
    if (!node.publicKey) throw new Error('Could not derive a key from this recovery phrase.');
    const address = paymentFor(node.publicKey, scriptType, network).address;
    if (!address) throw new Error('Could not derive a Bitcoin address.');
    return { address, network, secret: { kind: 'mnemonic', phrase, path, scriptType } };
  });
}

function decodeWif(wif: string): { privateKey: Uint8Array; network: WalletNetwork } {
  let raw: Uint8Array;
  try {
    raw = base58check.decode(wif);
  } catch {
    throw new Error('This is not a valid private key or recovery phrase.');
  }
  const network: WalletNetwork | null = raw[0] === 0x80 ? 'bitcoin' : raw[0] === 0xef ? 'testnet' : null;
  if (!network) throw new Error('This is not a valid Bitcoin private key.');
  if (raw.length === 33) {
    throw new Error('Uncompressed private keys are not supported. Use a compressed key or a recovery phrase.');
  }
  if (raw.length !== 34 || raw[33] !== 0x01) throw new Error('This is not a valid Bitcoin private key.');
  const privateKey = raw.slice(1, 33);
  try {
    pubECDSA(privateKey, true);
  } catch {
    throw new Error('This is not a valid Bitcoin private key.');
  }
  return { privateKey, network };
}

function wifCandidates(wif: string): KeyCandidate[] {
  const { privateKey, network } = decodeWif(wif);
  const publicKey = pubECDSA(privateKey, true);
  const types: ScriptType[] = ['p2wpkh', 'p2sh-p2wpkh', 'p2pkh'];
  return types.map((scriptType) => {
    const address = paymentFor(publicKey, scriptType, network).address;
    if (!address) throw new Error('Could not derive a Bitcoin address.');
    return { address, network, secret: { kind: 'wif', wif, scriptType } };
  });
}

/**
 * Parses what the user pasted into the import box: a WIF private key, a 64-character hex
 * private key, or a 12/24-word recovery phrase. Returns the possible addresses for it, with the
 * modern native SegWit address first.
 */
export function parseSecretInput(input: string, network: WalletNetwork): KeyCandidate[] {
  const value = input.trim();
  if (!value) throw new Error('Paste a private key or recovery phrase.');
  const words = normalizePhrase(value).split(' ');
  if (words.length > 1) {
    if (words.length !== 12 && words.length !== 24) {
      throw new Error('A recovery phrase must have 12 or 24 words.');
    }
    const phrase = words.join(' ');
    if (!validateMnemonic(phrase, wordlist)) {
      throw new Error('This recovery phrase is not valid. Check the spelling and order of the words.');
    }
    return mnemonicCandidates(phrase, network);
  }
  if (/^[0-9a-f]{64}$/i.test(value)) {
    const privateKey = hex.decode(value.toLowerCase());
    try {
      pubECDSA(privateKey, true);
    } catch {
      throw new Error('This is not a valid Bitcoin private key.');
    }
    return wifCandidates(btc.WIF(btcNetwork(network)).encode(privateKey));
  }
  return wifCandidates(value);
}

/** The only public addresses that may be opened without a key (the owner's view-only wallets). */
export const ALLOWED_ADDRESS_IMPORTS = [
  'bc1qceh624tlg85az7yy4ad95u68uyczlhjq2p5gwz',
  'bc1qxq988kf74ucxs5798f6hqkl2609xfe5l4739tp',
];

/** Accept the allowed public addresses in the existing import field without treating them as keys. */
export function parseWalletInput(input: string, network: WalletNetwork): KeyCandidate[] {
  const value = input.trim();
  if (ALLOWED_ADDRESS_IMPORTS.includes(value.toLowerCase())) {
    try {
      const address = /^(bc1|tb1)/i.test(value) ? value.toLowerCase() : value;
      if (/^(bc1|tb1)/i.test(value) && value !== value.toLowerCase() && value !== value.toUpperCase()) {
        throw new Error('Mixed-case address');
      }
      btc.Address(btcNetwork(network)).decode(address);
      return [{ address, network, secret: { kind: 'address', address } }];
    } catch {
      // A key/phrase may share an address prefix; preserve the existing key parser.
    }
  }
  return parseSecretInput(value, network);
}

function privateKeyFor(secret: WalletSecret): Uint8Array {
  if (secret.kind === 'address') throw new Error('Import this wallet’s private key or recovery phrase to send bitcoin.');
  if (secret.kind === 'wif') return decodeWif(secret.wif).privateKey;
  const node = HDKey.fromMasterSeed(mnemonicToSeedSync(secret.phrase)).derive(secret.path);
  if (!node.privateKey) throw new Error('Could not unlock this wallet key.');
  return new Uint8Array(node.privateKey);
}

async function passwordKey(password: string, salt: Uint8Array, iterations: number) {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptSecret(secret: WalletSecret, password: string): Promise<EncryptedSecret> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await passwordKey(password, salt, PBKDF2_ITERATIONS);
  const data = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    new TextEncoder().encode(JSON.stringify(secret)),
  );
  return { v: 1, salt: base64.encode(salt), iv: base64.encode(iv), data: base64.encode(new Uint8Array(data)), iterations: PBKDF2_ITERATIONS };
}

export async function decryptSecret(vault: EncryptedSecret, password: string): Promise<WalletSecret> {
  try {
    const key = await passwordKey(password, base64.decode(vault.salt), vault.iterations);
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: base64.decode(vault.iv) as BufferSource },
      key,
      base64.decode(vault.data) as BufferSource,
    );
    return JSON.parse(new TextDecoder().decode(plain)) as WalletSecret;
  } catch {
    throw new Error('Incorrect password.');
  }
}

/** Builds and signs a payment from the wallet's own coins, sending change back to the same address. */
export function buildSignedTransaction(options: {
  secret: WalletSecret;
  network: WalletNetwork;
  fromAddress: string;
  utxos: Utxo[];
  to: string;
  amountSats: number;
  feeRate: number;
  /** Spend every coin to the recipient with no change; amountSats is ignored. */
  sendMax?: boolean;
}) {
  const { secret, network, fromAddress, utxos, to, amountSats, feeRate, sendMax } = options;
  if (secret.kind === 'address') throw new Error('Import this wallet’s private key or recovery phrase to send bitcoin.');
  const privateKey = privateKeyFor(secret);
  try {
    const payment = paymentFor(pubECDSA(privateKey, true), secret.scriptType, network);
    if (payment.address !== fromAddress) {
      throw new Error('This key does not match the selected wallet. No transaction was sent.');
    }
    if (!utxos.length) throw new Error('This wallet has no bitcoin available to send.');
    const inputs = utxos.map((utxo) => ({
      txid: hex.decode(utxo.txid),
      index: utxo.vout,
      witnessUtxo: { script: payment.script, amount: BigInt(utxo.value) },
      ...('redeemScript' in payment && payment.redeemScript ? { redeemScript: payment.redeemScript } : {}),
    }));
    if (sendMax) return signSendMax(inputs, privateKey, to, network, feeRate);
    let selection: ReturnType<typeof btc.selectUTXO>;
    try {
      selection = btc.selectUTXO(inputs, [{ address: to, amount: BigInt(amountSats) }], 'default', {
        feePerByte: BigInt(Math.max(1, Math.ceil(feeRate))),
        changeAddress: fromAddress,
        network: btcNetwork(network),
        createTx: true,
        bip69: true,
        allowLegacyWitnessUtxo: true,
      });
    } catch (error) {
      throw new Error(
        error instanceof Error && /address/i.test(error.message)
          ? 'The recipient address is not valid for this network.'
          : 'This transaction could not be prepared. Check the amount and recipient.',
      );
    }
    if (!selection || !selection.tx || selection.fee === undefined) {
      throw new Error('Not enough bitcoin to cover this amount plus the network fee.');
    }
    const tx = selection.tx;
    tx.sign(privateKey);
    tx.finalize();
    return { hex: tx.hex, txid: tx.id, feeSats: Number(selection.fee) };
  } finally {
    privateKey.fill(0);
  }
}

const DUST_SATS = 546;
const INPUT_VBYTES: Record<string, number> = { bc1: 68, tb1: 68, '3': 91, '2': 91 };

/** Rough "send max" amount for display: balance minus a fee for one output and no change. */
export function estimateMaxSendSats(utxos: Utxo[], fromAddress: string, feeRate: number) {
  const total = utxos.reduce((sum, utxo) => sum + utxo.value, 0);
  const prefix = fromAddress.slice(0, 3).toLowerCase();
  const perInput = INPUT_VBYTES[prefix] ?? INPUT_VBYTES[fromAddress[0]!] ?? 148;
  const vbytes = 11 + utxos.length * perInput + 43;
  const max = total - Math.ceil(vbytes * Math.max(1, Math.ceil(feeRate)));
  return max > DUST_SATS ? max : 0;
}

function signSendMax(
  inputs: Parameters<btc.Transaction['addInput']>[0][],
  privateKey: Uint8Array,
  to: string,
  network: WalletNetwork,
  feeRate: number,
) {
  const total = inputs.reduce((sum, input) => sum + (input.witnessUtxo?.amount ?? 0n), 0n);
  const rate = BigInt(Math.max(1, Math.ceil(feeRate)));
  const build = (amount: bigint) => {
    const tx = new btc.Transaction({ allowLegacyWitnessUtxo: true });
    for (const input of inputs) tx.addInput(input);
    try {
      tx.addOutputAddress(to, amount, btcNetwork(network));
    } catch {
      throw new Error('The recipient address is not valid for this network.');
    }
    tx.sign(privateKey);
    tx.finalize();
    return tx;
  };
  // Sign once to measure the exact size, then rebuild with the real fee.
  const probe = build(total > 1000n ? total - 1000n : 1n);
  const fee = BigInt(probe.vsize) * rate;
  const amount = total - fee;
  if (amount <= BigInt(DUST_SATS)) throw new Error('Not enough bitcoin to cover the network fee.');
  const tx = build(amount);
  return { hex: tx.hex, txid: tx.id, feeSats: Number(fee), amountSats: Number(amount) };
}

export type PinRecord = { v: 1; salt: string; hash: string; iterations: number };

/** App lock PINs are 4 to 6 digits, numbers only. */
export function isValidPin(pin: string) {
  return /^\d{4,6}$/.test(pin);
}

async function pinHash(pin: string, salt: Uint8Array, iterations: number) {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: salt as BufferSource, iterations, hash: 'SHA-256' }, material, 256);
  return base64.encode(new Uint8Array(bits));
}

export async function createPinRecord(pin: string): Promise<PinRecord> {
  if (!isValidPin(pin)) throw new Error('Use 4 to 6 numbers for your PIN.');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { v: 1, salt: base64.encode(salt), hash: await pinHash(pin, salt, PBKDF2_ITERATIONS), iterations: PBKDF2_ITERATIONS };
}

export async function verifyPin(record: PinRecord, pin: string) {
  if (!isValidPin(pin)) return false;
  return (await pinHash(pin, base64.decode(record.salt), record.iterations)) === record.hash;
}
