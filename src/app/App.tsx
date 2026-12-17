import { claimAddress } from '@/lib/address-claims';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, Route, Switch, useLocation } from '@/lib/router-compat';
import { QRCodeSVG } from 'qrcode.react';
import {
  ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Bitcoin, Blocks,
  Check, ChevronDown, ChevronRight, Delete, FileText, Printer, CircleHelp, Clipboard, Copy, Eye, EyeOff,
  ExternalLink, FileClock, Info, KeyRound, Layers3, LockKeyhole,
  Plus, Radio, RefreshCw, Search, Settings2, ShieldCheck, SlidersHorizontal,
  Trash2, Wallet as WalletIcon, X,
} from 'lucide-react';
import NotFound from '@/components/not-found';
import PriceChart from './PriceChart';
import LatestBlocks from './LatestBlocks';
import {
  fetchAddressBalance,
  fetchFeeEstimates,
  fetchHistoricalPriceUsd,
  fetchMarketPriceUsd,
  fetchTipHeight,
  fetchTransactionPage,
  isValidBitcoinAddress,
  OLDER_TRANSACTIONS_PER_PAGE,
  type ChainTransaction,
  type FeeEstimates,
} from '@/lib/bitcoin';
import {
  buildSignedTransaction,
  decryptSecret,
  createPinRecord,
  isValidPin,
  verifyPin,
  type PinRecord,
  encryptSecret,
  estimateMaxSendSats,
  newRecoveryPhrase,
  parseSecretInput,
  parseWalletInput,
  type EncryptedSecret,
  type KeyCandidate,
} from '@/lib/wallet-keys';
import { broadcastTransaction, fetchUtxos } from '@/lib/wallet-chain';

type Network = 'bitcoin' | 'testnet';
type AccessMode = 'key' | 'address';
export type Wallet = {
  id: string;
  address: string;
  label: string;
  accessMode: AccessMode;
  network: Network;
  balanceSats: number | null;
  pendingSats: number | null;
  /** The wallet's private key or recovery phrase, encrypted with the user's password. */
  vault: EncryptedSecret;
};
export type Transaction = {
  txid: string;
  timestamp: string;
  direction: 'in' | 'out';
  amountSats: number;
  feeSats: number;
  confirmations: number;
  status: string;
  counterparty: string;
};
export type MarketQuote = { priceUsd: number; updatedAt: string };

const navItems = [
  { href: '/', label: 'Overview', icon: Layers3 },
  { href: '/history', label: 'History', icon: FileClock },
  { href: '/send', label: 'Send', icon: ArrowUpRight },
  { href: '/receive', label: 'Receive', icon: ArrowDownLeft },
  { href: '/wallets', label: 'Wallets', icon: WalletIcon },
  { href: '/settings', label: 'Settings', icon: Settings2 },
];

function readWallets(): Wallet[] {
  try {
    const stored = localStorage.getItem('satoshi-wallets');
    if (!stored) return [];
    // Keep encrypted imports, including explicitly imported public addresses.
    return (JSON.parse(stored) as Wallet[])
      .filter((wallet) => Boolean(wallet.vault?.data))
      .map((wallet) => ({ ...wallet, accessMode: wallet.accessMode === 'address' ? 'address' as const : 'key' as const }));
  } catch {
    return [];
  }
}

function shortAddress(address: string) {
  return address.length > 24 ? `${address.slice(0, 10)}…${address.slice(-9)}` : address;
}

function formatBtc(sats: number | null | undefined) {
  if (sats == null) return '—';
  return (sats / 100_000_000).toFixed(8);
}

function formatAmount(sats: number | null | undefined, unit: string) {
  if (sats == null) return '—';
  return unit === 'sat'
    ? `${Math.round(sats).toLocaleString()} sats`
    : `${formatBtc(sats)} BTC`;
}

const TX_PRICES_KEY = 'satoshi-tx-prices';

function formatUsd(value: number | null | undefined) {
  if (value == null || !Number.isFinite(value)) return '—';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 2,
  }).format(value);
}

function formatDate(value: number | null) {
  if (value == null) return 'Unconfirmed · time not yet set';
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(value);
}

function explorerUrl(network: Network | undefined, txid: string) {
  return `${network === 'testnet' ? 'https://mempool.space/testnet' : 'https://mempool.space'}/tx/${txid}`;
}

function printDocument() {
  document.body.classList.add('printing-doc');
  window.print();
  document.body.classList.remove('printing-doc');
}

function PageTitle({ eyebrow, title, description, children }: {
  eyebrow: string; title: string; description: string; children?: ReactNode;
}) {
  return <div className="page-heading"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1>{description && <p>{description}</p>}</div>{children && <div className="page-actions">{children}</div>}</div>;
}

function EmptyState({ icon: Icon, title, description, action }: {
  icon: typeof WalletIcon; title: string; description: string; action?: React.ReactNode;
}) {
  return <div className="empty-state"><div className="empty-icon"><Icon /></div><h3>{title}</h3><p>{description}</p>{action}</div>;
}

const AUTO_LOCK_MS = 5 * 60 * 1000;

/** PIN entry: a tap-to-fill box, so the phone never opens its letter keyboard. */
function PinDots({ id, value, active, onSelect }: {
  id: string; value: string; active: boolean; onSelect: () => void;
}) {
  const slots = Math.max(4, value.length);
  return (
    <button type="button" id={id} className={`pin-dots ${active ? 'active' : ''}`} onClick={onSelect}>
      {Array.from({ length: slots }, (_, index) => <span key={index} className={`pin-dot ${index < value.length ? 'on' : ''}`} />)}
    </button>
  );
}

function PinKeypad({ onDigit, onBackspace, onClear }: {
  onDigit: (digit: string) => void; onBackspace: () => void; onClear: () => void;
}) {
  return (
    <div className="pin-keypad" role="group" aria-label="PIN number pad">
      {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
        <button key={digit} type="button" className="pin-key" onClick={() => onDigit(digit)}>{digit}</button>
      ))}
      <button type="button" className="pin-key pin-key-quiet" onClick={onClear}>Clear</button>
      <button type="button" className="pin-key" onClick={() => onDigit('0')}>0</button>
      <button type="button" className="pin-key pin-key-quiet" onClick={onBackspace} aria-label="Delete last number"><Delete /></button>
    </div>
  );
}

function App() {
  const [location, setLocation] = useLocation();
  const [wallets, setWallets] = useState<Wallet[]>(readWallets);
  const [selectedId, setSelectedId] = useState<string>(() => localStorage.getItem('satoshi-selected-wallet') || '');
  const [modal, setModal] = useState<'import' | 'import-key' | 'create' | 'backup' | 'review' | 'wallet-manager' | 'receipt' | 'statement' | 'price-chart' | 'balance-info' | 'block-info' | null>(null);
  const [receiptTx, setReceiptTx] = useState<ChainTransaction | null>(null);
  const [toast, setToast] = useState('');
  const [secretInput, setSecretInput] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [sendPassword, setSendPassword] = useState('');
  const [pendingPhrase, setPendingPhrase] = useState('');
  const [phraseSaved, setPhraseSaved] = useState(false);
  const [walletError, setWalletError] = useState('');
  const [working, setWorking] = useState(false);
  const [walletLabel, setWalletLabel] = useState('');
  const [network, setNetwork] = useState<Network>('bitcoin');
  const [amount, setAmount] = useState('');
  const [sendMax, setSendMax] = useState(false);
  const [loadingMax, setLoadingMax] = useState(false);
  const [destination, setDestination] = useState('');
  const [feeRate, setFeeRate] = useState('standard');
  const [historySearch, setHistorySearch] = useState('');
  const [historyFilter, setHistoryFilter] = useState('all');
  const lastSyncWalletKey = useRef<string | null>(null);
  const [settings, setSettings] = useState(() => {
    try {
      const saved = localStorage.getItem('satoshi-preferences');
      return saved ? { fiat: true, compact: false, testnet: false, ...JSON.parse(saved) } : { fiat: true, compact: false, testnet: false };
    } catch {
      return { fiat: true, compact: false, testnet: false };
    }
  });
  const [displayUnit, setDisplayUnit] = useState(() => localStorage.getItem('satoshi-display-unit') || 'BTC');
  const [transactions, setTransactions] = useState<ChainTransaction[]>([]);
  const transactionsRef = useRef<ChainTransaction[]>([]);
  const [transactionCount, setTransactionCount] = useState<number | null>(null);
  const [priceUsd, setPriceUsd] = useState<number | null>(null);
  const [txPrices, setTxPrices] = useState<Record<string, number>>(() => {
    try { return JSON.parse(localStorage.getItem(TX_PRICES_KEY) ?? '{}') as Record<string, number>; } catch { return {}; }
  });
  const [priceError, setPriceError] = useState('');
  const [priceLoading, setPriceLoading] = useState(true);
  const [tipHeight, setTipHeight] = useState<number | null>(null);
  const [feeEstimates, setFeeEstimates] = useState<FeeEstimates | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState('');
  const [syncTick, setSyncTick] = useState(0);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [allowPublicLookup, setAllowPublicLookup] = useState(false);
  const [sending, setSending] = useState(false);
  const [sentTxid, setSentTxid] = useState('');
  const [hideBalance, setHideBalance] = useState(() => localStorage.getItem('satoshi-hide-balance') === 'true');
  const selectedWallet = wallets.find((wallet) => wallet.id === selectedId) ?? wallets[0];
  const [locked, setLocked] = useState(true);
  const [unlockPassword, setUnlockPassword] = useState('');
  const [unlockError, setUnlockError] = useState('');
  const [unlocking, setUnlocking] = useState(false);
  const [pinRecord, setPinRecord] = useState<PinRecord | null>(() => {
    try { return JSON.parse(localStorage.getItem('satoshi-app-pin') || 'null'); } catch { return null; }
  });
  const [pinInput, setPinInput] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  // Wallet vaults are encrypted with the 4-digit code once this flag is set; older vaults used a password.
  const [vaultsUsePin, setVaultsUsePin] = useState(() => localStorage.getItem('satoshi-vault-pin') === '1');
  const needsMigration = wallets.length > 0 && !vaultsUsePin;
  const sessionPin = useRef('');
  const [pinTarget, setPinTarget] = useState<'new' | 'confirm'>('new');
  const lastActivity = useRef(Date.now());
  const settingPin = !pinRecord || needsMigration;

  // App lock: lock again after AUTO_LOCK_MS without use, including while the app was in the background.
  useEffect(() => {
    if (locked) return;
    lastActivity.current = Date.now();
    const touch = () => { lastActivity.current = Date.now(); };
    const check = () => { if (Date.now() - lastActivity.current >= AUTO_LOCK_MS) { setLocked(true); setModal(null); setSendPassword(''); } };
    const events = ['pointerdown', 'keydown', 'scroll', 'touchstart'] as const;
    events.forEach((name) => window.addEventListener(name, touch, { passive: true }));
    // Minimizing or switching away locks right away, so the code is asked on return.
    const onVisible = () => { if (document.visibilityState === 'hidden') { setLocked(true); setModal(null); setSendPassword(''); setPinInput(''); setPinConfirm(''); setUnlockError(''); } };
    document.addEventListener('visibilitychange', onVisible);
    const timer = window.setInterval(check, 15_000);
    return () => {
      events.forEach((name) => window.removeEventListener(name, touch));
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(timer);
    };
  }, [locked]);

  function finishUnlock() {
    setLocked(false);
    setUnlockPassword('');
    setPinInput('');
    setPinConfirm('');
    setUnlockError('');
    setPinTarget('new');
  }

  function pressPinDigit(digit: string) {
    setUnlockError('');
    if (settingPin && pinTarget === 'confirm') {
      setPinConfirm((value) => (value.length >= 4 ? value : value + digit));
      return;
    }
    setPinInput((value) => {
      const max = settingPin ? 4 : 6;
      const next = value.length >= max ? value : value + digit;
      if (settingPin && next.length === 4) setPinTarget('confirm');
      return next;
    });
  }

  function backspacePin() {
    setUnlockError('');
    if (settingPin && pinTarget === 'confirm') setPinConfirm((value) => value.slice(0, -1));
    else setPinInput((value) => value.slice(0, -1));
  }

  function clearPin() {
    setUnlockError('');
    if (settingPin && pinTarget === 'confirm') setPinConfirm('');
    else setPinInput('');
  }

  // On a computer, typing digits or Backspace still fills the PIN box.
  useEffect(() => {
    if (!locked) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) return;
      if (/^[0-9]$/.test(event.key)) { event.preventDefault(); pressPinDigit(event.key); }
      else if (event.key === 'Backspace') { event.preventDefault(); backspacePin(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [locked, settingPin, pinTarget]);

  // Check after each completed PIN candidate; keep shorter candidates editable for 5–6 digit PINs.
  useEffect(() => {
    if (!locked || settingPin || !pinRecord || !isValidPin(pinInput)) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void verifyPin(pinRecord, pinInput).then((matches) => {
        if (cancelled) return;
        if (matches) { sessionPin.current = pinInput; finishUnlock(); }
        else {
          setUnlockError('Incorrect PIN.');
          if (pinInput.length === 6) setPinInput('');
        }
      }).catch(() => {
        if (!cancelled) setUnlockError('Could not check your PIN. Please try again.');
      });
    }, 250);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [locked, settingPin, pinRecord, pinInput]);

  async function unlockApp(event: FormEvent) {
    event.preventDefault();
    if (!settingPin) return;
    setUnlocking(true);
    setUnlockError('');
    try {
      if (settingPin) {
        // New code. Wallets saved with the old password are re-locked with the code once (password asked only then).
        if (!/^\d{4}$/.test(pinInput)) { setUnlockError('Your code must be 4 numbers.'); return; }
        if (pinInput !== pinConfirm) { setUnlockError('The codes do not match.'); return; }
        if (needsMigration) {
          let migrated: Wallet[];
          try {
            migrated = await Promise.all(wallets.map(async (wallet) => ({ ...wallet, vault: await encryptSecret(await decryptSecret(wallet.vault, unlockPassword), pinInput) })));
          } catch { setUnlockError('Incorrect old wallet password.'); return; }
          setWallets(migrated);
          localStorage.setItem('satoshi-wallets', JSON.stringify(migrated));
        }
        localStorage.setItem('satoshi-vault-pin', '1');
        setVaultsUsePin(true);
        const record = await createPinRecord(pinInput);
        localStorage.setItem('satoshi-app-pin', JSON.stringify(record));
        setPinRecord(record);
        sessionPin.current = pinInput;
        finishUnlock();
        return;
      }
      if (pinRecord && await verifyPin(pinRecord, pinInput)) { sessionPin.current = pinInput; finishUnlock(); }
      else { setUnlockError('Incorrect PIN.'); setPinInput(''); }
    } finally {
      setUnlocking(false);
    }
  }

  function lockApp() {
    setModal(null);
    setSendPassword('');
    setUnlockPassword('');
    setPinInput('');
    setPinConfirm('');
    setUnlockError('');
    setPinTarget('new');
    setLocked(true);
  }

  useEffect(() => { localStorage.setItem('satoshi-wallets', JSON.stringify(wallets)); }, [wallets]);
  useEffect(() => { localStorage.setItem('satoshi-preferences', JSON.stringify(settings)); }, [settings]);
  useEffect(() => { localStorage.setItem('satoshi-display-unit', displayUnit); }, [displayUnit]);
  useEffect(() => { localStorage.setItem('satoshi-hide-balance', String(hideBalance)); }, [hideBalance]);
  useEffect(() => {
    if (selectedWallet) {
      setSelectedId(selectedWallet.id);
      localStorage.setItem('satoshi-selected-wallet', selectedWallet.id);
    }
  }, [selectedWallet]);
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    if (modal !== 'wallet-manager') return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setModal(null);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [modal]);

  const title = navItems.find((item) => item.href === location)?.label ?? 'Overview';

  // Past prices never change: cache each confirmed transaction's BTC/USD price at its block time.
  useEffect(() => {
    const missing = transactions.filter((t) => t.timestamp != null && txPrices[t.txid] == null);
    if (!missing.length) return;
    let active = true;
    void (async () => {
      for (const t of missing) {
        if (!active) return;
        try {
          const value = await fetchHistoricalPriceUsd(t.timestamp! / 1000);
          if (!active) return;
          setTxPrices((current) => {
            const next = { ...current, [t.txid]: value };
            try { localStorage.setItem(TX_PRICES_KEY, JSON.stringify(next)); } catch { /* storage full */ }
            return next;
          });
        } catch { /* falls back to the current price until it loads */ }
      }
    })();
    return () => { active = false; };
  }, [transactions, txPrices]);

  // USD value at the time of the transaction; pending ones use the current price.
  const txUsd = (t: ChainTransaction, sats = t.amountSats) => {
    const rate = txPrices[t.txid] ?? priceUsd;
    return rate == null ? null : sats / 100_000_000 * rate;
  };

  useEffect(() => {
    let active = true;
    const refreshPrice = async () => {
      if (active) setPriceLoading(true);
      try {
        const value = await fetchMarketPriceUsd();
        if (active) {
          setPriceUsd(value);
          setPriceError('');
        }
      } catch (error) {
        if (active) {
          setPriceUsd(null);
          setPriceError(error instanceof Error ? error.message : 'Bitcoin price is unavailable.');
        }
      } finally {
        if (active) setPriceLoading(false);
      }
    };
    void refreshPrice();
    const interval = window.setInterval(refreshPrice, 60_000);
    return () => { active = false; window.clearInterval(interval); };
  }, []);

  useEffect(() => {
    let active = true;
    const wallet = selectedWallet;
    const walletKey = wallet ? `${wallet.id}:${wallet.address}:${wallet.network}` : '';
    const walletChanged = lastSyncWalletKey.current !== walletKey;
    lastSyncWalletKey.current = walletKey;
    if (walletChanged) {
      transactionsRef.current = [];
      setTransactions([]);
      setTransactionCount(null);
      setTipHeight(null);
      setFeeEstimates(null);
      setHasMore(false);
    }
    setSyncError('');
    if (!wallet) {
      setSyncing(false);
      return () => { active = false; };
    }
    const refresh = async () => {
      setSyncing(true);
      setSyncError('');
      const errors: string[] = [];
      const [heightResult, balanceResult] = await Promise.allSettled([
        fetchTipHeight(wallet.network),
        fetchAddressBalance(wallet.address, wallet.network),
      ]);
      if (!active) return;

      let height: number | null = null;
      let totalTransactionCount: number | null = null;
      if (heightResult.status === 'fulfilled') {
        height = heightResult.value;
        setTipHeight(height);
      } else {
        errors.push(heightResult.reason instanceof Error ? heightResult.reason.message : 'Unable to read the latest Bitcoin block.');
      }

      if (balanceResult.status === 'fulfilled') {
        const balance = balanceResult.value;
        totalTransactionCount = balance.transactionCount;
        setTransactionCount(balance.transactionCount);
        setWallets((current) => current.map((item) =>
          item.id === wallet.id
            ? { ...item, balanceSats: balance.balanceSats, pendingSats: balance.pendingSats }
            : item,
        ));
      } else {
        errors.push(balanceResult.reason instanceof Error ? balanceResult.reason.message : 'Unable to load this Bitcoin balance.');
      }

      void fetchFeeEstimates(wallet.network)
        .then((fees) => { if (active) setFeeEstimates(fees); })
        .catch(() => {});

      if (height !== null) {
        try {
          const firstPage = await fetchTransactionPage(wallet.address, wallet.network, height);
          if (!active) return;
          const existingTransactions = walletChanged ? [] : transactionsRef.current;
          const recentIds = new Set(firstPage.map((transaction) => transaction.txid));
          const mergedTransactions = [
            ...firstPage,
            ...existingTransactions.filter((transaction) => !recentIds.has(transaction.txid)),
          ];
          transactionsRef.current = mergedTransactions;
          setTransactions(mergedTransactions);
          if (totalTransactionCount !== null) {
            setHasMore(mergedTransactions.length < totalTransactionCount);
          } else if (walletChanged) {
            setHasMore(firstPage.length >= OLDER_TRANSACTIONS_PER_PAGE);
          }
        } catch (error) {
          errors.push(error instanceof Error ? error.message : 'Unable to load this wallet’s transactions.');
        }
      }
      if (active) {
        setSyncError(errors.join(' · '));
        setSyncing(false);
      }
    };
    void refresh();
    const interval = window.setInterval(refresh, 60_000);
    return () => { active = false; window.clearInterval(interval); };
  }, [selectedWallet?.id, selectedWallet?.address, selectedWallet?.network, syncTick]);

  const walletUsd = selectedWallet?.balanceSats != null && priceUsd != null
    ? (selectedWallet.balanceSats / 100_000_000) * priceUsd
    : null;
  const visibleTransactions = transactions.filter((transaction) => {
    const matchesType = historyFilter === 'all' || transaction.direction === historyFilter;
    const query = historySearch.trim().toLowerCase();
    const matchesSearch = !query ||
      transaction.txid.toLowerCase().includes(query) ||
      transaction.counterparty.toLowerCase().includes(query);
    return matchesType && matchesSearch;
  });

  async function loadOlderTransactions() {
    if (!selectedWallet || !tipHeight || transactions.length === 0) return;
    setLoadingOlder(true);
    try {
      const nextPage = await fetchTransactionPage(
        selectedWallet.address,
        selectedWallet.network,
        tipHeight,
        transactionsRef.current[transactionsRef.current.length - 1].txid,
      );
      const currentTransactions = transactionsRef.current;
      const seen = new Set(currentTransactions.map((transaction) => transaction.txid));
      const mergedTransactions = [
        ...currentTransactions,
        ...nextPage.filter((transaction) => !seen.has(transaction.txid)),
      ];
      transactionsRef.current = mergedTransactions;
      setTransactions(mergedTransactions);
      setHasMore(
        nextPage.length >= OLDER_TRANSACTIONS_PER_PAGE &&
        (transactionCount === null || mergedTransactions.length < transactionCount),
      );
      setSyncError('');
    } catch (error) {
      setSyncError(error instanceof Error ? error.message : 'Unable to load older transactions.');
    } finally {
      setLoadingOlder(false);
    }
  }

  async function signAndSend() {
    if (!selectedWallet) return;
    if (selectedWallet.accessMode === 'address') {
      setToast('Import this wallet’s private key or recovery phrase to send bitcoin.');
      return;
    }
    const amountSats = Math.round(Number(amount) * 100_000_000);
    if (!Number.isSafeInteger(amountSats) || amountSats <= 0) {
      setToast('Enter a valid Bitcoin amount');
      return;
    }
    if (!sendPassword) {
      setToast('Enter your 4-digit code to send');
      return;
    }
    setSending(true);
    try {
      let secret;
      try { secret = await decryptSecret(selectedWallet.vault, sendPassword); } catch { throw new Error('Incorrect code.'); }
      const fees = feeEstimates ?? await fetchFeeEstimates(selectedWallet.network);
      const selectedFeeRate = feeRate === 'slow' ? fees.economyFee : feeRate === 'fast' ? fees.fastestFee : fees.halfHourFee;
      const utxos = await fetchUtxos(selectedWallet.address, selectedWallet.network);
      const signed = buildSignedTransaction({
        secret,
        network: selectedWallet.network,
        fromAddress: selectedWallet.address,
        utxos,
        to: destination.trim(),
        amountSats,
        feeRate: selectedFeeRate,
        sendMax,
      });
      const txid = await broadcastTransaction(signed.hex, selectedWallet.network);
      setSentTxid(txid);
      setSendPassword('');
      setSendMax(false);
      setModal(null);
      setToast('Transaction sent to the Bitcoin network');
      setSyncTick((value) => value + 1);
      setLocation('/history');
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'The transaction could not be sent.');
    } finally {
      setSending(false);
    }
  }

  function feeRateFor(fees: FeeEstimates, key = feeRate) {
    return key === 'slow' ? fees.economyFee : key === 'fast' ? fees.fastestFee : fees.halfHourFee;
  }

  async function fillMaxAmount(key = feeRate) {
    if (!selectedWallet || loadingMax) return;
    setLoadingMax(true);
    try {
      const fees = feeEstimates ?? await fetchFeeEstimates(selectedWallet.network);
      const utxos = await fetchUtxos(selectedWallet.address, selectedWallet.network);
      const max = estimateMaxSendSats(utxos, selectedWallet.address, feeRateFor(fees, key));
      if (max <= 0) {
        setSendMax(false);
        setToast('Not enough bitcoin to cover the network fee.');
        return;
      }
      setAmount((max / 100_000_000).toFixed(8));
      setSendMax(true);
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'Could not check your available balance.');
    } finally {
      setLoadingMax(false);
    }
  }

  function closeWalletModal() {
    setModal(null);
    setSecretInput('');
    setPassword('');
    setPasswordConfirm('');
    setPendingPhrase('');
    setPhraseSaved(false);
    setWalletError('');
    setAllowPublicLookup(false);
  }

  async function checkPassword() {
    return sessionPin.current ? '' : 'Lock the app and open it with your code first.';
  }

  async function saveWallet(candidate: KeyCandidate, message: string) {
    const existing = wallets.find((wallet) => wallet.address === candidate.address && wallet.network === candidate.network);
    if (existing && !(existing.accessMode === 'address' && candidate.secret.kind !== 'address')) {
      setSelectedId(existing.id);
      closeWalletModal();
      setToast('This wallet is already on this device');
      return;
    }
    const vault = await encryptSecret(candidate.secret, sessionPin.current);
    const saved: Wallet = {
      id: existing?.id ?? `wallet-${Date.now()}`, address: candidate.address, label: walletLabel.trim() || existing?.label || 'Bitcoin wallet',
      accessMode: candidate.secret.kind === 'address' ? 'address' : 'key', network: candidate.network, balanceSats: null, pendingSats: null, vault,
    };
    localStorage.setItem('satoshi-vault-pin', '1');
    setVaultsUsePin(true);
    setWallets((current) => existing ? current.map((wallet) => wallet.id === existing.id ? saved : wallet) : [...current, saved]);
    setSelectedId(saved.id);
    setWalletLabel('');
    closeWalletModal();
    setToast(message);
  }

  async function importWallet(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!secretInput.trim() || !allowPublicLookup || working) return;
    setWorking(true);
    setWalletError('');
    try {
      const passwordError = await checkPassword();
      if (passwordError) throw new Error(passwordError);
      const candidates = parseWalletInput(secretInput, network);
      // Use the address type that already has history; default to native SegWit for unused keys.
      let chosen = candidates[0];
      for (const candidate of candidates) {
        try {
          const balance = await fetchAddressBalance(candidate.address, candidate.network);
          if ((balance.transactionCount ?? 0) > 0) { chosen = candidate; break; }
        } catch {
          // Fall back to the default address if a lookup fails.
        }
      }
      if (chosen.secret.kind === 'address') await claimAddress(chosen.address);
      await saveWallet(chosen, 'Wallet imported');
    } catch (error) {
      setWalletError(error instanceof Error ? error.message : 'This wallet could not be imported.');
    } finally {
      setWorking(false);
    }
  }

  async function startCreateWallet(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (working) return;
    setWorking(true);
    setWalletError('');
    try {
      const passwordError = await checkPassword();
      if (passwordError) throw new Error(passwordError);
      setPendingPhrase(newRecoveryPhrase());
      setPhraseSaved(false);
      setModal('backup');
    } catch (error) {
      setWalletError(error instanceof Error ? error.message : 'The wallet could not be created.');
    } finally {
      setWorking(false);
    }
  }

  async function finishCreateWallet() {
    if (!pendingPhrase || !phraseSaved || working) return;
    setWorking(true);
    try {
      await saveWallet(parseSecretInput(pendingPhrase, network)[0], 'Wallet created');
    } catch (error) {
      setWalletError(error instanceof Error ? error.message : 'The wallet could not be created.');
    } finally {
      setWorking(false);
    }
  }

  async function loadMoreTransactions() {
    await loadOlderTransactions();
  }

  function removeWallet(walletId: string) {
    const nextWallets = wallets.filter((wallet) => wallet.id !== walletId);
    setWallets(nextWallets);
    if (selectedId === walletId) {
      setSelectedId(nextWallets[0]?.id ?? '');
      localStorage.setItem('satoshi-selected-wallet', nextWallets[0]?.id ?? '');
    }
    setToast('Wallet removed from this device');
  }

  async function copyText(value: string, message: string) {
    try {
      await navigator.clipboard.writeText(value);
      setToast(message);
    } catch {
      setToast('Clipboard access is unavailable in this browser');
    }
  }

  function openImport() { setModal('import'); }

  const passwordFields = null;

  if (locked) {
    return (
      <div className="modal-backdrop lock-screen" role="presentation">
        <section className="modal" role="dialog" aria-modal="true" aria-labelledby="lock-title">
          <div className="lock-mark" aria-hidden="true"><LockKeyhole /></div>
          <div className="modal-header"><div><h2 id="lock-title">{settingPin ? 'Create your 4-digit code' : 'Enter your 4-digit code'}</h2><p>{settingPin ? (needsMigration ? 'This code replaces your wallet password. Enter your old password one last time.' : 'You’ll use this code to open the app, add wallets and send bitcoin.') : 'Enter your code to open the app.'}</p></div></div>
          <form onSubmit={(event) => void unlockApp(event)}>
            {settingPin ? <div className="pin-fields">
              <div className="field"><label htmlFor="new-pin">New code</label><PinDots id="new-pin" value={pinInput} active={pinTarget === 'new'} onSelect={() => setPinTarget('new')} /></div>
              <div className="field"><label htmlFor="confirm-pin">Confirm code</label><PinDots id="confirm-pin" value={pinConfirm} active={pinTarget === 'confirm'} onSelect={() => setPinTarget('confirm')} /></div>
            </div> : <div className="field"><label htmlFor="unlock-pin">Code</label><PinDots id="unlock-pin" value={pinInput} active onSelect={() => setPinTarget('new')} /></div>}
            <PinKeypad onDigit={pressPinDigit} onBackspace={backspacePin} onClear={clearPin} />
            <p className="pin-hint">{settingPin ? 'Tap a box, then tap the numbers. Only numbers go in here.' : 'Tap the numbers to enter your code.'}</p>
            {needsMigration && <div className="field"><label htmlFor="unlock-password">Old wallet password (one time)</label><input id="unlock-password" type="password" className="field-input" value={unlockPassword} onChange={(e) => { setUnlockPassword(e.target.value); setUnlockError(''); }} autoComplete="current-password" placeholder="Enter your password" /></div>}
            {unlockError && <div className="alert-warning" role="alert">{unlockError}</div>}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 9, marginTop: 14 }}>
              {!settingPin ? <button type="button" className="button button-quiet" onClick={() => setUnlockError('Your code can’t be reset. Clear this site’s data in your browser, then import your wallets again with their recovery phrases.')}>Forgot code?</button> : <span />}
              {settingPin && <button type="submit" className="button button-primary" disabled={pinInput.length < 4 || pinConfirm.length < 4 || (needsMigration && !unlockPassword) || unlocking}><KeyRound /> {unlocking ? 'Checking…' : 'Save code'}</button>}
            </div>
          </form>
        </section>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <aside className="side-rail" aria-label="Primary navigation">
        <Link href="/" className="brand"><span className="brand-mark"><img src="/brand-logo.png" alt="" /></span><span>Satoshi<span style={{ color: '#79d992' }}>.</span></span></Link>
        <div className="rail-caption">Wallet</div>
        <nav className="nav-list">
          {navItems.map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} className={`nav-item ${location === href ? 'active' : ''}`} data-testid={`link-nav-${label.toLowerCase()}`}>
              <Icon /><span>{label}</span>
            </Link>
          ))}
        </nav>
        <div className="rail-bottom">
          <div className="rail-caption">Network</div>
          <div className="network-chip"><span className="network-dot" />Bitcoin {selectedWallet?.network === 'testnet' ? 'testnet' : 'mainnet'} <ChevronDown size={14} style={{ marginLeft: 'auto' }} /></div>
          <div className="rail-footer">BITCOIN NETWORK<br />Your Bitcoin, at a glance.</div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left"><span>Bitcoin wallet</span><span>/</span><span className="crumb">{title}</span></div>
          <div className="topbar-right"><span className="top-status"><span className="tiny-dot" /> {syncing ? 'Syncing activity' : syncError ? 'Sync issue' : selectedWallet ? 'Wallet ready' : 'No wallet connected'}</span>{wallets.length > 0 && <button className="top-icon" aria-label="Lock app" onClick={lockApp}><LockKeyhole /></button>}<button className="top-icon" aria-label="Wallet help" onClick={() => setToast('Your keys are encrypted on this device. Your 4-digit code is needed to send.')}><CircleHelp /></button></div>
        </header>

        <div className="page-wrap">
          <Switch>
            <Route path="/">
              <div className="overview-heading">
                <span className="overview-bitcoin-mark" aria-hidden="true"><img src="/brand-logo.png" alt="" /></span>
                <PageTitle eyebrow="Bitcoin wallet" title="Overview" description="" />
              </div>
              <div className="overview-actions" aria-label="Bitcoin wallet actions">
                <Link className="overview-action overview-action-send" href="/send">
                  <span className="overview-action-icon"><ArrowUpRight /></span>
                  <span className="overview-action-copy"><strong>Send</strong><small>Send bitcoin</small></span>
                </Link>
                <Link className="overview-action overview-action-receive" href="/receive">
                  <span className="overview-action-icon"><ArrowDownLeft /></span>
                  <span className="overview-action-copy"><strong>Receive</strong><small>Receive bitcoin</small></span>
                </Link>
              </div>
              <section className="balance-card" aria-label="Wallet balance overview">
                <div className="balance-top"><span className="label-soft">My Wallet</span>
                  <button className="wallet-select" type="button" aria-label="Open My Wallet" aria-haspopup="dialog" aria-expanded={modal === 'wallet-manager'} onClick={() => setModal('wallet-manager')}>
                    <span>{selectedWallet?.label ?? 'Manage wallets'}</span><ChevronDown size={14} />
                  </button>
                </div>
                <div className={`balance-value ${displayUnit === 'USD' ? 'balance-value-dollar' : ''}`} data-testid="text-wallet-balance">{selectedWallet?.balanceSats == null ? '—' : hideBalance ? '••••••' : displayUnit === 'USD' ? formatUsd(walletUsd) : displayUnit === 'sat' ? Math.round(selectedWallet.balanceSats).toLocaleString() : formatBtc(selectedWallet.balanceSats)}<span className="unit">{displayUnit === 'USD' ? walletUsd == null ? 'USD value unavailable' : 'USD' : selectedWallet?.balanceSats == null ? 'BTC balance unavailable' : displayUnit === 'sat' ? 'sats' : 'BTC'}</span></div>
                <div className="balance-sub balance-usd">{hideBalance ? '••••••' : displayUnit === 'USD' ? formatAmount(selectedWallet?.balanceSats, 'BTC') : formatUsd(walletUsd)} {displayUnit !== 'USD' && <span>approximate USD value</span>}</div>
                <div className="balance-sub">{selectedWallet ? shortAddress(selectedWallet.address) : 'Create or import a wallet to get started'}</div>
                <div className="balance-bottom">
                  <div className="balance-stat"><span>Pending</span><strong>{formatAmount(selectedWallet?.pendingSats, displayUnit)}</strong></div>
                  <div className="balance-stat"><span>Network</span><strong>{selectedWallet?.network ?? '—'}</strong></div>
                  <button className="balance-stat" style={{ background: 'none', border: 0, padding: 0 }} onClick={() => setHideBalance((hidden) => !hidden)} aria-label={hideBalance ? 'Show balance' : 'Hide balance'}>{hideBalance ? <Eye size={14} /> : <EyeOff size={14} />}<span>{hideBalance ? 'Show' : 'Privacy'}</span></button>
                </div>
              </section>
              <div className="stat-row">
                <div className="card mini-stat mini-stat-clickable" role="button" tabIndex={0} aria-label="Open on-chain balance details" onClick={() => setModal('balance-info')} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setModal('balance-info'); } }}><span>On-chain balance</span><strong>{selectedWallet?.balanceSats == null ? 'Not synced' : formatAmount(selectedWallet.balanceSats, displayUnit)}</strong><em>{syncing ? 'Checking the Bitcoin network' : syncError || (selectedWallet ? 'Confirmed balance' : 'No wallet selected')}</em><ChevronRight className="mini-stat-chevron" size={20} aria-hidden="true" /></div>
                <div className="card mini-stat mini-stat-clickable" role="button" tabIndex={0} aria-label="Open Bitcoin price chart" onClick={() => setModal('price-chart')} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setModal('price-chart'); } }}><span>Bitcoin price</span><strong>{formatUsd(priceUsd)}</strong><em>{priceUsd == null ? priceLoading ? 'Loading live market quote' : priceError || 'Market quote unavailable' : 'Current BTC/USD rate · live market data'}</em><ChevronRight className="mini-stat-chevron" size={20} aria-hidden="true" /></div>
                <div className="card mini-stat mini-stat-clickable" role="button" tabIndex={0} aria-label="Open latest block details" onClick={() => setModal('block-info')} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setModal('block-info'); } }}><span>Latest block</span><strong>{tipHeight?.toLocaleString() ?? '—'}</strong><em>{tipHeight ? 'Bitcoin network height' : 'Awaiting network sync'}</em><ChevronRight className="mini-stat-chevron" size={20} aria-hidden="true" /></div>
              </div>
              <div className="overview-grid">
                <section className="card section-card">
                  <div className="section-head"><div><h2>Recent activity</h2><span className="sub">{selectedWallet ? `${transactions.length} recent transactions` : 'Your recent transactions will appear here'}</span></div><Link href="/history" className="text-link">Full history <ArrowUpRight /></Link></div>
                  {transactions.length ? <div className={`transaction-list ${settings.compact ? 'compact' : ''}`}>{transactions.slice(0, 5).map((transaction) => <div className="transaction-row" key={transaction.txid}>
                    <span className={`transaction-icon ${transaction.direction}`} aria-hidden="true">{transaction.direction === 'in' ? <ArrowDownLeft /> : <ArrowUpRight />}</span>
                    <div className="transaction-main"><strong>{transaction.direction === 'in' ? 'Received bitcoin' : 'Sent bitcoin'}</strong><span>{formatDate(transaction.timestamp)} · {transaction.status} {transaction.confirmations ? `· ${transaction.confirmations} conf.` : ''}</span></div>
                    <div className="transaction-value"><strong className={`transaction-amount ${transaction.direction === 'in' ? 'amount-received' : 'amount-sent'}`}>{transaction.direction === 'in' ? '+' : '−'}{formatAmount(transaction.amountSats, displayUnit)}</strong><span className={`transaction-usd ${transaction.direction === 'in' ? 'usd-received' : 'usd-debited'}`}>{txUsd(transaction) == null ? 'USD unavailable' : formatUsd(txUsd(transaction))}</span></div>
                  </div>)}</div> : <EmptyState icon={ArrowLeftRight} title={syncing ? 'Loading transactions' : syncError ? 'Chain data is unavailable' : 'Nothing to show yet'} description={selectedWallet ? syncError || 'No transactions yet.' : 'Add a wallet to see recent activity.'} />}
                </section>
              </div>
            </Route>
            <Route path="/history">
              <PageTitle eyebrow="Bitcoin transactions" title="History" description="Browse your recent Bitcoin transactions and receipts.">
                {selectedWallet && <button className="button button-secondary" disabled={!transactions.length} onClick={() => setModal('statement')}><FileText /> Statement</button>}
                {selectedWallet && <button className="button button-secondary" disabled={syncing} onClick={() => setSyncTick((value) => value + 1)}><RefreshCw className={syncing ? 'spinning' : ''} /> {syncing ? 'Syncing' : 'Sync now'}</button>}
              </PageTitle>
              <section className="card table-card">
                <div className="section-card section-head" style={{ margin: 0, flexWrap: 'wrap' }}>
                  <div><h2>Transaction history</h2><span className="sub">{transactions.length ? transactionCount !== null ? `${transactions.length.toLocaleString()} of ${transactionCount.toLocaleString()} transactions loaded` : `${transactions.length.toLocaleString()} transactions loaded` : selectedWallet ? syncing ? 'Syncing transactions' : 'No transactions loaded' : 'Select a wallet to view transactions'}</span></div>
                  <div className="table-toolbar">
                    <label className="searchbox"><Search /><input data-testid="input-history-search" value={historySearch} onChange={(e) => setHistorySearch(e.target.value)} placeholder="Search transactions" /></label>
                    <select className="select-control" value={historyFilter} onChange={(e) => setHistoryFilter(e.target.value)} aria-label="Filter transaction type"><option value="all">All activity</option><option value="in">Received</option><option value="out">Sent</option></select>
                  </div>
                </div>
                {visibleTransactions.length ? <div className={`transaction-list history-transactions ${settings.compact ? 'compact' : ''}`}>{visibleTransactions.map((transaction) => <article className="transaction-row receipt-row" key={transaction.txid}>
                  <span className={`transaction-icon ${transaction.direction}`} aria-hidden="true">{transaction.direction === 'in' ? <ArrowDownLeft /> : <ArrowUpRight />}</span>
                  <div className="transaction-main">
                    <strong>{transaction.direction === 'in' ? 'Received' : 'Sent'} · {transaction.status}{transaction.confirmations ? ` · ${transaction.confirmations} confirmations` : ''}</strong>
                    <span>{formatDate(transaction.timestamp)} · {transaction.direction === 'in' ? 'From' : 'To'} {transaction.counterparty}</span>
                    <button type="button" className="txid-link receipt-open" onClick={() => { setReceiptTx(transaction); setModal('receipt'); }}><FileText size={12} /> View receipt · {shortAddress(transaction.txid)}</button>
                  </div>
                  <div className="transaction-value"><strong className={`transaction-amount ${transaction.direction === 'in' ? 'amount-received' : 'amount-sent'}`}>{transaction.direction === 'in' ? '+' : '−'}{formatAmount(transaction.amountSats, displayUnit)}</strong><span className={`transaction-usd ${transaction.direction === 'in' ? 'usd-received' : 'usd-debited'}`}>{txUsd(transaction) == null ? 'USD unavailable' : formatUsd(txUsd(transaction))}</span>{transaction.direction === 'out' && <small>Fee {formatBtc(transaction.feeSats)} BTC</small>}</div>
                </article>)}</div> : <div className="empty-state" style={{ margin: '4px 18px 18px' }}><div className="empty-icon"><FileClock /></div><h3>{syncError ? 'Could not load transactions' : historySearch || historyFilter !== 'all' ? 'No matching transactions' : 'No transactions yet'}</h3><p>{syncError || (selectedWallet ? 'No transactions found yet.' : 'Create or import a wallet to view transaction history.')}</p><button className="button button-secondary" onClick={() => setLocation('/wallets')}>Manage wallets</button></div>}
                {hasMore && <div className="history-load"><button className="button button-secondary" onClick={loadMoreTransactions} disabled={loadingOlder}>{loadingOlder ? 'Loading older transactions…' : 'Load earlier transactions'}</button></div>}
              </section>
              {sentTxid && <div className="notice" style={{ marginTop: 15 }}><Check /><div><strong>Transaction submitted</strong><span><a className="txid-link" href={`${selectedWallet?.network === 'testnet' ? 'https://mempool.space/testnet' : 'https://mempool.space'}/tx/${sentTxid}`} target="_blank" rel="noreferrer">{shortAddress(sentTxid)} <ExternalLink size={12} /></a> · Waiting for the network to confirm it.</span></div></div>}
              <div className="notice" style={{ marginTop: 15 }}><Info /><div><strong>USD values are estimates</strong><span>USD values use the BTC price at the time of each transaction.</span></div></div>
            </Route>
            <Route path="/send">
              <PageTitle eyebrow="Bitcoin transfer" title="Prepare a send" description="Review the recipient, amount, and network fee before approval." />
              <div className="form-layout send-layout">
                <section className="card form-card">
                  {!selectedWallet && <div className="notice" style={{ marginBottom: 20 }}><Info /><div><strong>No wallet selected</strong><span>Create or import a wallet to prepare a transfer.</span></div></div>}
                  <div className="field"><label htmlFor="send-to">Recipient address</label><input id="send-to" className="field-input" value={destination} onChange={(e) => setDestination(e.target.value.trim())} placeholder="Paste a Bitcoin address" autoComplete="off" aria-invalid={!!destination && !isValidBitcoinAddress(destination, selectedWallet?.network ?? network)} /><span className="field-hint">{destination && !isValidBitcoinAddress(destination, selectedWallet?.network ?? network) ? 'This does not look like a Bitcoin address for the selected network.' : 'Enter the Bitcoin address you want to pay.'}</span></div>
                  <div className="field"><label htmlFor="send-amount">Amount</label><div className="input-wrap"><input id="send-amount" inputMode="decimal" className="field-input" value={amount} onChange={(e) => { setSendMax(false); setAmount(e.target.value.replace(/[^0-9.]/g, '')); }} placeholder="0.00000000" /><span className="input-suffix">BTC</span></div><div className="max-row"><span className="field-hint">{sendMax ? 'Sending your whole balance. The network fee is taken from it.' : priceUsd != null && Number(amount) > 0 ? `≈ ${formatUsd(Number(amount) * priceUsd)}` : 'Enter an amount or send everything.'}</span><button type="button" className={`max-button ${sendMax ? 'on' : ''}`} disabled={!selectedWallet || loadingMax} onClick={() => void fillMaxAmount()}>{loadingMax ? 'Checking…' : 'Send max'}</button></div></div>
                  <div className="field"><label>Fee priority</label><div className="radio-row">{[['slow', 'Economy', feeEstimates ? `${feeEstimates.economyFee} sat/vB` : 'Loading estimate'], ['standard', 'Standard', feeEstimates ? `${feeEstimates.halfHourFee} sat/vB` : 'Loading estimate'], ['fast', 'Priority', feeEstimates ? `${feeEstimates.fastestFee} sat/vB` : 'Loading estimate']].map(([key, label, hint]) => <button type="button" className={`fee-option ${feeRate === key ? 'selected' : ''}`} onClick={() => { setFeeRate(key); if (sendMax) void fillMaxAmount(key); }} key={key}><strong>{label}</strong><small>{hint}</small></button>)}</div><span className="field-hint">{sendMax ? 'The network fee is taken from your balance.' : 'The network fee is added on top of the amount.'}</span></div>
                  <button className="button button-primary" disabled={!selectedWallet || !isValidBitcoinAddress(destination, selectedWallet?.network ?? network) || Number(amount) <= 0} onClick={() => { setSentTxid(''); setModal('review'); }}>Review transfer <ArrowUpRight /></button>
                </section>
              </div>
            </Route>
            <Route path="/receive">
              <PageTitle eyebrow="Receive bitcoin" title="Receive Bitcoin" description="Share the address below to receive funds." />
              {selectedWallet ? <div className="receive-panel">
                <section className="card section-card">
                  <div className="section-head"><div><h2>{selectedWallet.label}</h2><span className="sub">Bitcoin address</span></div><span className="status-pill">{selectedWallet.network}</span></div>
                  <div className="field"><label>Bitcoin address</label><div className="address-box"><span className="address-text">{selectedWallet.address}</span><button className="icon-button" aria-label="Copy address" onClick={() => copyText(selectedWallet.address, 'Address copied')}><Copy /></button></div><span className="field-hint">Confirm the Bitcoin network before sharing.</span></div>
                  <button className="button button-primary" onClick={() => copyText(selectedWallet.address, 'Address copied')}> <Clipboard /> Copy address</button>
                </section>
                <section className="card section-card">
                  <div className="section-head"><div><h2>QR code</h2><span className="sub">Scannable Bitcoin payment address</span></div></div>
                  <div className="qr-wrap"><div className="qr-surface"><QRCodeSVG value={`bitcoin:${selectedWallet.address}`} size={208} level="M" includeMargin /></div><span>Scan to receive bitcoin</span></div>
                </section>
              </div> : <EmptyState icon={ArrowDownLeft} title="Create or import a wallet" description="Your Bitcoin receive address and QR code will appear here." action={<button className="button button-primary" onClick={openImport}><Plus /> Import wallet</button>} />}
            </Route>
            <Route path="/wallets">
              <PageTitle eyebrow="Bitcoin accounts" title="Wallets" description="Manage your Bitcoin wallets.">
                <button className="button button-primary" onClick={openImport}><Plus /> Import wallet</button>
              </PageTitle>
              {wallets.length ? <div className="wallet-grid">{wallets.map((wallet) => <section className="card wallet-card" key={wallet.id} data-testid={`card-wallet-${wallet.id}`}>
                <div className="wallet-avatar"><Bitcoin /></div><div className="wallet-info"><h3>{wallet.label}</h3><p title={wallet.address}>{wallet.address}</p><div className="wallet-meta"><span className="tag">{wallet.network}</span></div></div>
                <div style={{ display: 'grid', gap: 7 }}><button className="icon-button" aria-label={`Select ${wallet.label}`} onClick={() => { setSelectedId(wallet.id); setToast(`${wallet.label} selected`); }}><Check /></button><button className="icon-button" aria-label={`Remove ${wallet.label}`} onClick={() => { if (window.confirm(`Remove “${wallet.label}” from this device? This does not affect the Bitcoin address.`)) removeWallet(wallet.id); }}><Trash2 /></button></div>
              </section>)}</div> : <EmptyState icon={WalletIcon} title="No wallets yet" description="Create a new wallet or import one with its private key or recovery phrase." action={<button className="button button-primary" onClick={openImport}><Plus /> Import wallet</button>} />}
            </Route>
            <Route path="/settings">
              <PageTitle eyebrow="Your preferences" title="Settings" description="Tune display and network preferences on this device." />
              <section className="card settings-section">
                <div className="section-head"><div><h2>Display</h2><span className="sub">Numbers and visual density</span></div><SlidersHorizontal size={16} color="#8bda9d" /></div>
                <div className="setting-row"><div><strong>Display unit</strong><span>Choose BTC, sats, or the dashboard’s USD value.</span></div><select aria-label="Display unit" className="select-control" value={displayUnit} onChange={(e) => { setDisplayUnit(e.target.value); setToast(`Display unit set to ${e.target.value}`); }}><option>BTC</option><option>sat</option><option value="USD">USD ($)</option></select></div>
                <div className="setting-row"><div><strong>Hide balances</strong><span>Mask amounts while keeping addresses visible.</span></div><button className={`toggle ${hideBalance ? 'on' : ''}`} aria-label="Toggle balance visibility" aria-pressed={hideBalance} onClick={() => setHideBalance(!hideBalance)} /></div>
                <div className="setting-row"><div><strong>Compact transaction rows</strong><span>Use a denser layout for on-chain receipts.</span></div><button className={`toggle ${settings.compact ? 'on' : ''}`} aria-label="Toggle compact transaction rows" aria-pressed={settings.compact} onClick={() => setSettings({ ...settings, compact: !settings.compact })} /></div>
              </section>
              <section className="card settings-section">
                <div className="section-head"><div><h2>Network</h2><span className="sub">Bitcoin chain information</span></div><Radio size={16} color="#8bda9d" /></div>
                <div className="setting-row"><div><strong>Bitcoin chain data</strong><span>{selectedWallet ? 'Live Bitcoin activity.' : 'Create or import a wallet to load Bitcoin activity.'}</span></div><span className={`status-pill ${tipHeight ? '' : 'status-muted'}`}>{tipHeight ? `Block ${tipHeight.toLocaleString()}` : 'Not synced'}</span></div>
                <div className="setting-row"><div><strong>Testnet visibility</strong><span>Show testnet as a selectable import network.</span></div><button className={`toggle ${settings.testnet ? 'on' : ''}`} aria-label="Toggle testnet visibility" aria-pressed={settings.testnet} onClick={() => setSettings({ ...settings, testnet: !settings.testnet })} /></div>
                <div className="setting-row"><div><strong>Exchange rates</strong><span>USD values use the current BTC exchange rate.</span></div><span className={`status-pill ${priceUsd ? '' : 'status-muted'}`}>{priceUsd ? formatUsd(priceUsd) : 'Unavailable'}</span></div>
              </section>
              <section className="card settings-section">
                <div className="section-head"><div><h2>Security & privacy</h2><span className="sub">Keep custody in your hands</span></div><ShieldCheck size={17} color="#8bda9d" /></div>
                <div className="setting-row"><div><strong>Encrypted wallet keys</strong><span>Stored in this browser only and locked with your 4-digit code. Clearing site data removes them, so keep your recovery phrase or private key safe.</span></div><span className="status-pill">On device</span></div>
              </section>
            </Route>
            <Route component={NotFound} />
          </Switch>
        </div>
      </main>

      <nav className="mobile-nav" aria-label="Mobile navigation">
        {navItems.filter((item) => item.href !== '/settings' && item.href !== '/send' && item.href !== '/receive').map(({ href, label, icon: Icon }) => <Link key={href} href={href} className={location === href ? 'active' : ''}><Icon /><span>{label}</span></Link>)}
        <Link href="/settings" className={location === '/settings' ? 'active' : ''}><Settings2 /><span>Settings</span></Link>
      </nav>

      {modal === 'wallet-manager' && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(null); }}>
        <section className="modal wallet-manager-modal" role="dialog" aria-modal="true" aria-labelledby="wallet-manager-title">
          <div className="modal-header">
            <div><h2 id="wallet-manager-title">My Wallet</h2><p>Choose a wallet or manage your accounts.</p></div>
            <button className="icon-button" onClick={() => setModal(null)} aria-label="Close wallet menu" autoFocus><X /></button>
          </div>
          {wallets.length > 0 ? <div className="wallet-manager-list">
            {wallets.map((wallet) => {
              const active = wallet.id === selectedWallet?.id;
              return <button className={`wallet-manager-wallet ${active ? 'active' : ''}`} type="button" key={wallet.id} aria-pressed={active} onClick={() => { setSelectedId(wallet.id); setModal(null); }}>
                <span className="wallet-manager-mark"><WalletIcon /></span>
                <span className="wallet-manager-copy"><strong>{wallet.label}</strong><small>{shortAddress(wallet.address)} · {wallet.network}</small></span>
                {active && <Check className="wallet-manager-check" />}
              </button>;
            })}
          </div> : <div className="wallet-manager-empty"><span className="wallet-manager-mark"><WalletIcon /></span><div><strong>No wallets yet</strong><small>Add a wallet to see its balance and activity here.</small></div></div>}
          <div className="wallet-manager-actions">
            <button className="button button-secondary" type="button" disabled={!selectedWallet || syncing} onClick={() => { setSyncTick((value) => value + 1); setModal(null); }}>
              <RefreshCw className={syncing ? 'spinning' : ''} /> {syncing ? 'Syncing' : 'Sync now'}
            </button>
            <button className="button button-primary" type="button" onClick={() => setModal('import')}><Plus /> Import wallet</button>
          </div>
        </section>
      </div>}

      {modal === 'import' && <div className="modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) closeWalletModal(); }}>
        <section className="modal" role="dialog" aria-modal="true" aria-labelledby="import-title">
          <div className="modal-header"><div><h2 id="import-title">Import wallet</h2><p>Create a new Bitcoin wallet or import one you already have.</p></div><button className="icon-button" onClick={closeWalletModal} aria-label="Close dialog"><X /></button></div>
          <div className="wallet-choice-list">
            <button type="button" className="wallet-manager-wallet" onClick={() => { setWalletError(''); setModal('create'); }}>
              <span className="wallet-manager-mark"><Plus /></span>
              <span className="wallet-manager-copy"><strong>Create new wallet</strong><small>Get a new Bitcoin wallet with a 12-word recovery phrase.</small></span>
            </button>
            <button type="button" className="wallet-manager-wallet" onClick={() => { setWalletError(''); setModal('import-key'); }}>
              <span className="wallet-manager-mark"><KeyRound /></span>
              <span className="wallet-manager-copy"><strong>Import existing wallet</strong><small>Use a private key or a 12/24-word recovery phrase.</small></span>
            </button>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 9 }}><button type="button" className="button button-quiet" onClick={closeWalletModal}>Cancel</button></div>
        </section>
      </div>}

      {modal === 'import-key' && <div className="modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) closeWalletModal(); }}>
        <section className="modal" role="dialog" aria-modal="true" aria-labelledby="import-key-title">
        <div className="modal-header"><div><h2 id="import-key-title">Import wallet</h2><p>Balances and transactions update from the Bitcoin network.</p></div><button className="icon-button" onClick={closeWalletModal} aria-label="Close dialog"><X /></button></div>
          <form onSubmit={importWallet}>
            <div className="field"><label htmlFor="wallet-label">Wallet label</label><input id="wallet-label" className="field-input" value={walletLabel} onChange={(e) => setWalletLabel(e.target.value)} placeholder="e.g. Cold storage" maxLength={36} /></div>
            <div className="field"><label htmlFor="wallet-secret">Private key</label><textarea id="wallet-secret" className="field-input" value={secretInput} onChange={(e) => setSecretInput(e.target.value)} placeholder="Private key or 12/24-word recovery phrase" rows={3} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} style={{ resize: 'vertical', lineHeight: 1.6 }} /><span className="field-hint">Supports private keys (WIF) and 12 or 24-word recovery phrases. Your key is encrypted and stays on this device.</span></div>
            <div className="field"><label htmlFor="wallet-network">Network</label><select id="wallet-network" className="field-select" value={network} onChange={(e) => setNetwork(e.target.value as Network)}><option value="bitcoin">Bitcoin mainnet</option><option value="testnet">Bitcoin testnet</option></select></div>
            {passwordFields}
            <label className="privacy-consent"><input type="checkbox" checked={allowPublicLookup} onChange={(event) => setAllowPublicLookup(event.target.checked)} /><span>I will keep this wallet’s private key and recovery phrase safe. They are the only way to access my bitcoin, and they cannot be recovered or reset if lost.</span></label>
            {walletError && <div className="alert-warning" role="alert">{walletError}</div>}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 9 }}><button type="button" className="button button-quiet" onClick={closeWalletModal}>Cancel</button><button type="submit" className="button button-primary" disabled={!secretInput.trim() || !allowPublicLookup || working}><Plus /> {working ? 'Importing…' : 'Import wallet'}</button></div>
          </form>
        </section>
      </div>}

      {modal === 'create' && <div className="modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) closeWalletModal(); }}>
        <section className="modal" role="dialog" aria-modal="true" aria-labelledby="create-title">
          <div className="modal-header"><div><h2 id="create-title">Create new wallet</h2><p>A new Bitcoin wallet is made on this device.</p></div><button className="icon-button" onClick={closeWalletModal} aria-label="Close dialog"><X /></button></div>
          <form onSubmit={startCreateWallet}>
            <div className="field"><label htmlFor="create-label">Wallet label</label><input id="create-label" className="field-input" value={walletLabel} onChange={(e) => setWalletLabel(e.target.value)} placeholder="e.g. Savings" maxLength={36} /></div>
            <div className="field"><label htmlFor="create-network">Network</label><select id="create-network" className="field-select" value={network} onChange={(e) => setNetwork(e.target.value as Network)}><option value="bitcoin">Bitcoin mainnet</option><option value="testnet">Bitcoin testnet</option></select></div>
            {passwordFields}
            {walletError && <div className="alert-warning" role="alert">{walletError}</div>}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 9 }}><button type="button" className="button button-quiet" onClick={closeWalletModal}>Cancel</button><button type="submit" className="button button-primary" disabled={working}><Plus /> {working ? 'Creating…' : 'Create wallet'}</button></div>
          </form>
        </section>
      </div>}

      {modal === 'backup' && <div className="modal-backdrop" role="presentation">
        <section className="modal" role="dialog" aria-modal="true" aria-labelledby="backup-title">
          <div className="modal-header"><div><h2 id="backup-title">Your recovery phrase</h2><p>Write these 12 words down in order and keep them somewhere safe. Anyone with them can spend this wallet’s bitcoin.</p></div></div>
          <ol className="phrase-grid" aria-label="Recovery phrase">{pendingPhrase.split(' ').map((word, index) => <li key={index}><span>{index + 1}</span>{word}</li>)}</ol>
          <div className="alert-warning">This is the only time these words are shown. If you lose them and forget your code, the bitcoin can’t be recovered.</div>
          <label className="privacy-consent"><input type="checkbox" checked={phraseSaved} onChange={(event) => setPhraseSaved(event.target.checked)} /><span>I’ve written down my 12-word recovery phrase.</span></label>
          {walletError && <div className="alert-warning" role="alert">{walletError}</div>}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 9 }}><button type="button" className="button button-quiet" disabled={working} onClick={closeWalletModal}>Cancel</button><button type="button" className="button button-primary" disabled={!phraseSaved || working} onClick={() => void finishCreateWallet()}><Check /> {working ? 'Saving…' : 'Finish'}</button></div>
        </section>
      </div>}

      {modal === 'review' && <div className="modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) { setModal(null); setSendPassword(''); } }}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="review-title">
        <div className="modal-header"><div><h2 id="review-title">Review transfer</h2><p>Enter your 4-digit code to sign and send.</p></div><button className="icon-button" onClick={() => { setModal(null); setSendPassword(''); }} aria-label="Close dialog"><X /></button></div>
        <div className="review-box">
          <div className="review-line"><span>Recipient</span><strong>{destination}</strong></div>
          <div className="review-line"><span>Amount</span><strong>{sendMax ? `≈ ${Number(amount).toFixed(8)} BTC (whole balance, minus fee)` : `${Number(amount).toFixed(8)} BTC`}</strong></div>
          <div className="review-line"><span>Current USD estimate</span><strong>{priceUsd == null ? 'Unavailable' : formatUsd(Number(amount) * priceUsd)}</strong></div>
          <div className="review-line"><span>Fee priority</span><strong>{feeRate}</strong></div>
          <div className="review-line"><span>Fee rate</span><strong>{feeEstimates ? `${feeRate === 'slow' ? feeEstimates.economyFee : feeRate === 'fast' ? feeEstimates.fastestFee : feeEstimates.halfHourFee} sat/vB` : 'Wallet will estimate'}</strong></div>
          <div className="review-line"><span>From address</span><strong>{selectedWallet ? shortAddress(selectedWallet.address) : 'No wallet selected'}</strong></div>
        </div>
        <div className="field"><label htmlFor="send-password">4-digit code</label><input id="send-password" type="password" inputMode="numeric" pattern="[0-9]*" maxLength={6} className="field-input" value={sendPassword} onChange={(e) => setSendPassword(e.target.value.replace(/\D/g, ''))} autoComplete="off" placeholder="••••" /></div>
        <div className="alert-warning">Bitcoin transactions can’t be reversed. Check the recipient address before sending.</div>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}><button className="button button-quiet" disabled={sending} onClick={() => { setModal(null); setSendPassword(''); }}>Edit transfer</button><button className="button button-primary" disabled={sending || !sendPassword} onClick={() => void signAndSend()}>{sending ? 'Signing & sending…' : 'Sign & send'} <ArrowUpRight /></button></div>
      </section></div>}
      {modal === 'balance-info' && <div className="modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setModal(null); }}>
        <section className="modal price-chart-modal" role="dialog" aria-modal="true" aria-labelledby="balance-info-title">
          <div className="modal-header"><div><h2 id="balance-info-title">On-chain balance</h2><p>{selectedWallet ? selectedWallet.label : 'No wallet selected'}</p></div><button className="icon-button" onClick={() => setModal(null)} aria-label="Close dialog"><X /></button></div>
          {selectedWallet ? <div className="detail-sheet"><div className="detail-grid">
            <div className="detail-wide"><span>Confirmed balance</span><strong>{formatAmount(selectedWallet.balanceSats, 'BTC')}</strong></div>
            <div><span>Value in USD</span><strong>{formatUsd(walletUsd)}</strong></div>
            <div><span>In sats</span><strong>{selectedWallet.balanceSats == null ? '—' : Math.round(selectedWallet.balanceSats).toLocaleString()}</strong></div>
            <div><span>Pending</span><strong>{formatAmount(selectedWallet.pendingSats, 'BTC')}</strong></div>
            <div><span>Transactions</span><strong>{transactions.length.toLocaleString()}</strong></div>
            <div className="detail-wide"><span>Address</span><strong>{selectedWallet.address}</strong></div>
            <div><span>Network</span><strong>{selectedWallet.network}</strong></div>
            <div><span>Status</span><strong>{syncing ? 'Syncing…' : syncError ? 'Sync failed' : 'Up to date'}</strong></div>
          </div></div> : <p className="price-chart-msg">Create or import a wallet to see its balance.</p>}
        </section>
      </div>}
      {modal === 'block-info' && <div className="modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setModal(null); }}>
        <section className="modal price-chart-modal" role="dialog" aria-modal="true" aria-labelledby="block-info-title">
          <div className="modal-header"><div><h2 id="block-info-title">Latest block {tipHeight ? `#${tipHeight.toLocaleString()}` : ''}</h2><p>Live Bitcoin network activity and fees.</p></div><button className="icon-button" onClick={() => setModal(null)} aria-label="Close dialog"><X /></button></div>
          <LatestBlocks network={selectedWallet?.network ?? 'bitcoin'} fees={feeEstimates} />
        </section>
      </div>}
      {modal === 'price-chart' && <div className="modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setModal(null); }}>
        <section className="modal price-chart-modal" role="dialog" aria-modal="true" aria-labelledby="price-chart-title">
          <div className="modal-header"><div><h2 id="price-chart-title">Bitcoin price</h2><p>Tap or drag on the chart to see the price at any time.</p></div><button className="icon-button" onClick={() => setModal(null)} aria-label="Close dialog"><X /></button></div>
          <PriceChart />
        </section>
      </div>}
      {modal === 'receipt' && receiptTx && <div className="modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setModal(null); }}>
        <section className="modal doc-modal print-area" role="dialog" aria-modal="true" aria-labelledby="receipt-title">
          <div className="doc-head">
            <span className="brand"><span className="brand-mark"><img src="/brand-logo.png" alt="" /></span><span>Satoshi<span style={{ color: '#00e5a0' }}>.</span></span></span>
            <button className="icon-button no-print" onClick={() => setModal(null)} aria-label="Close receipt"><X /></button>
          </div>
          <div className="doc-hero">
            <span className={`doc-icon ${receiptTx.direction}`}>{receiptTx.direction === 'in' ? <ArrowDownLeft /> : <ArrowUpRight />}</span>
            <h2 id="receipt-title">{receiptTx.direction === 'in' ? 'Bitcoin received' : 'Bitcoin sent'}</h2>
            <strong className={`doc-amount ${receiptTx.direction === 'in' ? 'amount-received' : 'amount-sent'}`}>{receiptTx.direction === 'in' ? '+' : '−'}{formatBtc(receiptTx.amountSats)} BTC</strong>
            <span className="doc-usd">{txUsd(receiptTx) == null ? 'USD unavailable' : `≈ ${formatUsd(txUsd(receiptTx))}`}</span>
            <span className={`status-pill ${receiptTx.confirmations ? '' : 'status-muted'}`}>{receiptTx.status}</span>
          </div>
          <div className="doc-tear" aria-hidden="true" />
          <div className="review-box doc-lines">
            <div className="review-line"><span>Date</span><strong>{formatDate(receiptTx.timestamp)}</strong></div>
            <div className="review-line"><span>{receiptTx.direction === 'in' ? 'From' : 'To'}</span><strong>{receiptTx.counterparty}</strong></div>
            <div className="review-line"><span>Wallet</span><strong>{selectedWallet?.label} · {selectedWallet ? shortAddress(selectedWallet.address) : ''}</strong></div>
            <div className="review-line"><span>Network fee</span><strong>{receiptTx.direction === 'out' ? `${formatBtc(receiptTx.feeSats)} BTC` : 'Paid by sender'}</strong></div>
            <div className="review-line"><span>Confirmations</span><strong>{receiptTx.confirmations.toLocaleString()}</strong></div>
            <div className="review-line"><span>Network</span><strong>{selectedWallet?.network === 'testnet' ? 'Bitcoin testnet' : 'Bitcoin mainnet'}</strong></div>
            <div className="review-line"><span>Transaction ID</span><strong>{receiptTx.txid}</strong></div>
          </div>
          <p className="doc-foot">Receipt generated {formatDate(Date.now())} · Satoshi Wallet</p>
          <div className="doc-actions no-print">
            <button className="button button-secondary" onClick={() => copyText(receiptTx.txid, 'Transaction ID copied')}><Copy /> Copy ID</button>
            <a className="button button-secondary" href={explorerUrl(selectedWallet?.network, receiptTx.txid)} target="_blank" rel="noreferrer"><ExternalLink /> Blockchain</a>
            <button className="button button-primary" onClick={printDocument}><Printer /> Save / Print</button>
          </div>
        </section>
      </div>}

      {modal === 'statement' && selectedWallet && (() => {
        const received = transactions.filter((t) => t.direction === 'in').reduce((sum, t) => sum + t.amountSats, 0);
        const sent = transactions.filter((t) => t.direction === 'out').reduce((sum, t) => sum + t.amountSats, 0);
        const fees = transactions.filter((t) => t.direction === 'out').reduce((sum, t) => sum + t.feeSats, 0);
        const times = transactions.map((t) => t.timestamp).filter((t): t is number => t != null);
        const sumUsd = (list: ChainTransaction[], fee = false) => {
          const values = list.map((t) => txUsd(t, fee ? t.feeSats : t.amountSats));
          return values.some((v) => v == null) ? '' : formatUsd(values.reduce<number>((a, v) => a + (v ?? 0), 0));
        };
        return <div className="modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setModal(null); }}>
          <section className="modal doc-modal statement-modal print-area" role="dialog" aria-modal="true" aria-labelledby="statement-title">
            <div className="doc-head">
              <span className="brand"><span className="brand-mark"><img src="/brand-logo.png" alt="" /></span><span>Satoshi<span style={{ color: '#00e5a0' }}>.</span></span></span>
              <button className="icon-button no-print" onClick={() => setModal(null)} aria-label="Close statement"><X /></button>
            </div>
            <div className="statement-title"><span className="eyebrow">Wallet statement</span><h2 id="statement-title">{selectedWallet.label}</h2><p>{selectedWallet.address}</p><p>{times.length ? `${new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(Math.min(...times))} – ${new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(Math.max(...times))}` : 'Pending transactions only'} · {transactions.length} transactions</p></div>
            <div className="statement-summary">
              <div><span>Current balance</span><strong>{formatBtc(selectedWallet.balanceSats)} BTC</strong><small>{formatUsd(walletUsd)}</small></div>
              <div><span>Total received</span><strong className="amount-received">+{formatBtc(received)}</strong><small>{sumUsd(transactions.filter((t) => t.direction === 'in'))}</small></div>
              <div><span>Total sent</span><strong className="amount-sent">−{formatBtc(sent)}</strong><small>{sumUsd(transactions.filter((t) => t.direction === 'out'))}</small></div>
              <div><span>Fees paid</span><strong>{formatBtc(fees)}</strong><small>{sumUsd(transactions.filter((t) => t.direction === 'out'), true)}</small></div>
            </div>
            <div className="statement-list">
              {transactions.map((t) => <button type="button" className="statement-row" key={t.txid} onClick={() => { setReceiptTx(t); setModal('receipt'); }}>
                <span className={`transaction-icon ${t.direction}`} aria-hidden="true">{t.direction === 'in' ? <ArrowDownLeft /> : <ArrowUpRight />}</span>
                <span className="statement-main"><strong>{t.direction === 'in' ? 'Received' : 'Sent'} · {t.status}</strong><small>{formatDate(t.timestamp)} · {shortAddress(t.txid)}</small></span>
                <span className="statement-value"><strong className={t.direction === 'in' ? 'amount-received' : 'amount-sent'}>{t.direction === 'in' ? '+' : '−'}{formatBtc(t.amountSats)}</strong><small>{txUsd(t) == null ? '' : formatUsd(txUsd(t))}</small></span>
              </button>)}
            </div>
            {hasMore && <p className="doc-foot no-print">Load earlier transactions in History to include them here.</p>}
            <p className="doc-foot">Statement generated {formatDate(Date.now())} · USD values use the BTC price at each transaction’s time · Satoshi Wallet</p>
            <div className="doc-actions no-print">
              <button className="button button-quiet" onClick={() => setModal(null)}>Close</button>
              <button className="button button-primary" onClick={printDocument}><Printer /> Save / Print</button>
            </div>
          </section>
        </div>;
      })()}
      {toast && <div className="toast" role="status" aria-live="polite">{toast}</div>}
    </div>
  );
}

export default App;
