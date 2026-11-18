import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, Route, Switch, useLocation } from '@/lib/router-compat';
import { QRCodeSVG } from 'qrcode.react';
import {
  ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Bitcoin, Blocks,
  Check, ChevronDown, CircleHelp, Clipboard, Copy, Eye, EyeOff,
  ExternalLink, FileClock, Info, KeyRound, Layers3, LockKeyhole,
  Plus, Radio, RefreshCw, Search, Settings2, ShieldCheck, SlidersHorizontal,
  Trash2, Wallet as WalletIcon, X,
} from 'lucide-react';
import NotFound from '@/components/not-found';
import {
  fetchAddressBalance,
  fetchFeeEstimates,
  fetchMarketPriceUsd,
  fetchTipHeight,
  fetchTransactionPage,
  isValidBitcoinAddress,
  OLDER_TRANSACTIONS_PER_PAGE,
  type ChainTransaction,
  type FeeEstimates,
} from '@/lib/bitcoin';

declare global {
  interface Window {
    unisat?: {
      requestAccounts: () => Promise<string[]>;
      getNetwork?: () => Promise<string>;
      sendBitcoin: (to: string, satoshis: number, options?: { feeRate?: number }) => Promise<string>;
    };
  }
}

type Network = 'bitcoin' | 'testnet';
type AccessMode = 'address' | 'signing';
export type Wallet = {
  id: string;
  address: string;
  label: string;
  accessMode: AccessMode;
  network: Network;
  balanceSats: number | null;
  pendingSats: number | null;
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
    return (JSON.parse(stored) as Wallet[]).map((wallet) => ({
      ...wallet,
      accessMode: wallet.accessMode === 'signing' ? 'signing' : 'address',
    }));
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

function App() {
  const [location, setLocation] = useLocation();
  const [wallets, setWallets] = useState<Wallet[]>(readWallets);
  const [selectedId, setSelectedId] = useState<string>(() => localStorage.getItem('satoshi-selected-wallet') || '');
  const [modal, setModal] = useState<'import' | 'create' | 'review' | 'wallet-manager' | null>(null);
  const [toast, setToast] = useState('');
  const [address, setAddress] = useState('');
  const [walletLabel, setWalletLabel] = useState('');
  const [network, setNetwork] = useState<Network>('bitcoin');
  const [amount, setAmount] = useState('');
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
  const [connecting, setConnecting] = useState(false);
  const [sentTxid, setSentTxid] = useState('');
  const [hideBalance, setHideBalance] = useState(() => localStorage.getItem('satoshi-hide-balance') === 'true');
  const selectedWallet = wallets.find((wallet) => wallet.id === selectedId) ?? wallets[0];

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
  const validAddress = isValidBitcoinAddress(address, network);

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

  async function connectAndSend() {
    if (!selectedWallet || !window.unisat) {
      setToast('Install and unlock UniSat, then retry the final signing step');
      return;
    }
    const amountSats = Math.round(Number(amount) * 100_000_000);
    if (!Number.isSafeInteger(amountSats) || amountSats <= 0) {
      setToast('Enter a valid Bitcoin amount');
      return;
    }
    setSending(true);
    try {
      const accounts = await window.unisat.requestAccounts();
      const signerAddress = accounts[0];
      if (!signerAddress) throw new Error('No Bitcoin account was returned by UniSat.');
      const signerNetwork = await window.unisat.getNetwork?.();
      if (signerNetwork && signerNetwork !== (selectedWallet.network === 'testnet' ? 'testnet' : 'livenet')) {
        throw new Error('Switch UniSat to the selected Bitcoin network, then retry. No transaction was sent.');
      }
      if (signerAddress !== selectedWallet.address) {
        throw new Error('The connected signer address does not match the selected wallet. No transaction was sent.');
      }
      const selectedFeeRate = feeEstimates
        ? (feeRate === 'slow' ? feeEstimates.economyFee : feeRate === 'fast' ? feeEstimates.fastestFee : feeEstimates.halfHourFee)
        : undefined;
      const txid = await window.unisat.sendBitcoin(destination.trim(), amountSats, selectedFeeRate ? { feeRate: selectedFeeRate } : undefined);
      setSentTxid(txid);
      setModal(null);
      setToast('Transaction submitted by your wallet');
      setLocation('/history');
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'The wallet did not authorize the transaction.');
    } finally {
      setSending(false);
    }
  }

  function importAddress(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validAddress || !allowPublicLookup) return;
    const existing = wallets.find((wallet) => wallet.address === address.trim());
    if (existing) {
      setSelectedId(existing.id);
      setAllowPublicLookup(false);
      setModal(null);
      setToast('This address is already in your wallet list');
      return;
    }
    const imported: Wallet = {
      id: `wallet-${Date.now()}`, address: address.trim(), label: walletLabel.trim() || 'Bitcoin wallet',
      accessMode: 'address', network: address.toLowerCase().startsWith('tb1') || /^[mn2]/.test(address) ? 'testnet' : network,
      balanceSats: null, pendingSats: null,
    };
    setWallets((current) => [...current, imported]);
    setSelectedId(imported.id);
    setAddress('');
    setWalletLabel('');
    setAllowPublicLookup(false);
    setModal(null);
    setToast('Wallet added');
  }

  async function connectSigner() {
    if (!window.unisat) {
      setToast('Install the UniSat browser extension, then connect your wallet.');
      return;
    }
    setConnecting(true);
    try {
      const accounts = await window.unisat.requestAccounts();
      const account = accounts[0];
      if (!account) throw new Error('No Bitcoin account was returned by UniSat.');
      const signerNetwork = await window.unisat.getNetwork?.();
      const connected: Wallet = {
        id: `signer-${account}`,
        address: account,
        label: 'UniSat wallet',
        accessMode: 'signing',
        network: signerNetwork === 'testnet' || /^(tb1|[mn2])/.test(account) ? 'testnet' : 'bitcoin',
        balanceSats: null,
        pendingSats: null,
      };
      setWallets((current) => [
        ...current.filter((wallet) => wallet.address !== account),
        connected,
      ]);
      setSelectedId(connected.id);
      setModal(null);
      setToast('UniSat connected. Approve each send in UniSat.');
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'The wallet connection was not approved.');
    } finally {
      setConnecting(false);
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

  return (
    <div className="app-shell">
      <aside className="side-rail" aria-label="Primary navigation">
        <Link href="/" className="brand"><span className="brand-mark"><Bitcoin /></span><span>Satoshi<span style={{ color: '#79d992' }}>.</span></span></Link>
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
          <div className="topbar-right"><span className="top-status"><span className="tiny-dot" /> {syncing ? 'Syncing activity' : syncError ? 'Sync issue' : selectedWallet ? 'Wallet ready' : 'No wallet connected'}</span><button className="top-icon" aria-label="Wallet help" onClick={() => setToast('Approve a send in UniSat to complete it.')}><CircleHelp /></button></div>
        </header>

        <div className="page-wrap">
          <Switch>
            <Route path="/">
              <div className="overview-heading">
                <span className="overview-bitcoin-mark" aria-hidden="true"><Bitcoin /></span>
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
                <div className="balance-value" data-testid="text-wallet-balance">{selectedWallet?.balanceSats == null ? '—' : hideBalance ? '••••••' : displayUnit === 'sat' ? Math.round(selectedWallet.balanceSats).toLocaleString() : formatBtc(selectedWallet.balanceSats)}<span className="unit">{selectedWallet?.balanceSats == null ? 'BTC balance unavailable' : displayUnit === 'sat' ? 'sats' : 'BTC'}</span></div>
                <div className="balance-sub balance-usd">{hideBalance ? '••••••' : formatUsd(walletUsd)} <span>approximate USD value</span></div>
                <div className="balance-sub">{selectedWallet ? shortAddress(selectedWallet.address) : 'Import or connect a wallet to get started'}</div>
                <div className="balance-bottom">
                  <div className="balance-stat"><span>Pending</span><strong>{formatAmount(selectedWallet?.pendingSats, displayUnit)}</strong></div>
                  <div className="balance-stat"><span>Network</span><strong>{selectedWallet?.network ?? '—'}</strong></div>
                  <button className="balance-stat" style={{ background: 'none', border: 0, padding: 0 }} onClick={() => setHideBalance((hidden) => !hidden)} aria-label={hideBalance ? 'Show balance' : 'Hide balance'}>{hideBalance ? <Eye size={14} /> : <EyeOff size={14} />}<span>{hideBalance ? 'Show' : 'Privacy'}</span></button>
                </div>
              </section>
              <div className="stat-row">
                <div className="card mini-stat"><span>On-chain balance</span><strong>{selectedWallet?.balanceSats == null ? 'Not synced' : formatAmount(selectedWallet.balanceSats, displayUnit)}</strong><em>{syncing ? 'Checking the Bitcoin network' : syncError || (selectedWallet ? 'Confirmed balance · mempool.space' : 'No wallet selected')}</em></div>
                <div className="card mini-stat"><span>Bitcoin price</span><strong>{formatUsd(priceUsd)}</strong><em>{priceUsd == null ? priceLoading ? 'Loading live market quote' : priceError || 'Market quote unavailable' : 'Current BTC/USD rate · live market data'}</em></div>
                <div className="card mini-stat"><span>Latest block</span><strong>{tipHeight?.toLocaleString() ?? '—'}</strong><em>{tipHeight ? 'Bitcoin network height' : 'Awaiting network sync'}</em></div>
              </div>
              <div className="overview-grid">
                <section className="card section-card">
                  <div className="section-head"><div><h2>Recent activity</h2><span className="sub">{selectedWallet ? `${transactions.length} recent transactions` : 'Your recent transactions will appear here'}</span></div><Link href="/history" className="text-link">Full history <ArrowUpRight /></Link></div>
                  {transactions.length ? <div className={`transaction-list ${settings.compact ? 'compact' : ''}`}>{transactions.slice(0, 5).map((transaction) => <div className="transaction-row" key={transaction.txid}>
                    <span className={`transaction-icon ${transaction.direction}`} aria-hidden="true">{transaction.direction === 'in' ? <ArrowDownLeft /> : <ArrowUpRight />}</span>
                    <div className="transaction-main"><strong>{transaction.direction === 'in' ? 'Received bitcoin' : 'Sent bitcoin'}</strong><span>{formatDate(transaction.timestamp)} · {transaction.status} {transaction.confirmations ? `· ${transaction.confirmations} conf.` : ''}</span></div>
                    <div className="transaction-value"><strong className={`transaction-amount ${transaction.direction === 'in' ? 'amount-received' : 'amount-sent'}`}>{transaction.direction === 'in' ? '+' : '−'}{formatAmount(transaction.amountSats, displayUnit)}</strong><span className={`transaction-usd ${transaction.direction === 'in' ? 'usd-received' : 'usd-debited'}`}>{priceUsd == null ? 'USD unavailable' : formatUsd(transaction.amountSats / 100_000_000 * priceUsd)}</span></div>
                  </div>)}</div> : <EmptyState icon={ArrowLeftRight} title={syncing ? 'Loading transactions' : syncError ? 'Chain data is unavailable' : 'Nothing to show yet'} description={selectedWallet ? syncError || 'No transactions yet.' : 'Add a wallet to see recent activity.'} />}
                </section>
              </div>
            </Route>
            <Route path="/history">
              <PageTitle eyebrow="Bitcoin transactions" title="History" description="Browse your recent Bitcoin transactions and receipts.">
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
                    <a className="txid-link" href={`${selectedWallet?.network === 'testnet' ? 'https://mempool.space/testnet' : 'https://mempool.space'}/tx/${transaction.txid}`} target="_blank" rel="noreferrer">Receipt {shortAddress(transaction.txid)} <ExternalLink size={12} /></a>
                  </div>
                  <div className="transaction-value"><strong className={`transaction-amount ${transaction.direction === 'in' ? 'amount-received' : 'amount-sent'}`}>{transaction.direction === 'in' ? '+' : '−'}{formatAmount(transaction.amountSats, displayUnit)}</strong><span className={`transaction-usd ${transaction.direction === 'in' ? 'usd-received' : 'usd-debited'}`}>{priceUsd == null ? 'USD unavailable' : `${formatUsd(transaction.amountSats / 100_000_000 * priceUsd)} est.`}</span>{transaction.direction === 'out' && <small>Fee {formatBtc(transaction.feeSats)} BTC</small>}</div>
                </article>)}</div> : <div className="empty-state" style={{ margin: '4px 18px 18px' }}><div className="empty-icon"><FileClock /></div><h3>{syncError ? 'Could not load transactions' : historySearch || historyFilter !== 'all' ? 'No matching transactions' : 'No transactions yet'}</h3><p>{syncError || (selectedWallet ? 'No transactions found yet.' : 'Import or connect a wallet to view transaction history.')}</p><button className="button button-secondary" onClick={() => setLocation('/wallets')}>Manage wallets</button></div>}
                {hasMore && <div className="history-load"><button className="button button-secondary" onClick={loadMoreTransactions} disabled={loadingOlder}>{loadingOlder ? 'Loading older transactions…' : 'Load earlier transactions'}</button></div>}
              </section>
              {sentTxid && <div className="notice" style={{ marginTop: 15 }}><Check /><div><strong>Transaction submitted</strong><span><a className="txid-link" href={`${selectedWallet?.network === 'testnet' ? 'https://mempool.space/testnet' : 'https://mempool.space'}/tx/${sentTxid}`} target="_blank" rel="noreferrer">{shortAddress(sentTxid)} <ExternalLink size={12} /></a> · Waiting for the network to confirm it.</span></div></div>}
              <div className="notice" style={{ marginTop: 15 }}><Info /><div><strong>USD values are estimates</strong><span>Bitcoin amounts, statuses, and times come from mempool.space. USD estimates use the current BTC exchange rate.</span></div></div>
            </Route>
            <Route path="/send">
              <PageTitle eyebrow="Bitcoin transfer" title="Prepare a send" description="Review the recipient, amount, and network fee before approval." />
              <div className="form-layout send-layout">
                <section className="card form-card">
                  {!selectedWallet && <div className="notice" style={{ marginBottom: 20 }}><Info /><div><strong>No wallet selected</strong><span>Import or connect a wallet to prepare a transfer.</span></div></div>}
                  <div className="field"><label htmlFor="send-to">Recipient address</label><input id="send-to" className="field-input" value={destination} onChange={(e) => setDestination(e.target.value.trim())} placeholder="Paste a Bitcoin address" autoComplete="off" aria-invalid={!!destination && !isValidBitcoinAddress(destination, selectedWallet?.network ?? network)} /><span className="field-hint">{destination && !isValidBitcoinAddress(destination, selectedWallet?.network ?? network) ? 'This does not look like a Bitcoin address for the selected network.' : 'Enter the Bitcoin address you want to pay.'}</span></div>
                  <div className="field"><label htmlFor="send-amount">Amount</label><div className="input-wrap"><input id="send-amount" inputMode="decimal" className="field-input" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} placeholder="0.00000000" /><span className="input-suffix">BTC</span></div></div>
                  <div className="field"><label>Fee priority</label><div className="radio-row">{[['slow', 'Economy', feeEstimates ? `${feeEstimates.economyFee} sat/vB` : 'Loading estimate'], ['standard', 'Standard', feeEstimates ? `${feeEstimates.halfHourFee} sat/vB` : 'Loading estimate'], ['fast', 'Priority', feeEstimates ? `${feeEstimates.fastestFee} sat/vB` : 'Loading estimate']].map(([key, label, hint]) => <button type="button" className={`fee-option ${feeRate === key ? 'selected' : ''}`} onClick={() => setFeeRate(key)} key={key}><strong>{label}</strong><small>{hint}</small></button>)}</div><span className="field-hint">Your wallet shows the final fee before you approve.</span></div>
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
              </div> : <EmptyState icon={ArrowDownLeft} title="Connect or import a wallet" description="Your Bitcoin receive address and QR code will appear here." action={<button className="button button-primary" onClick={openImport}><Plus /> Import wallet</button>} />}
            </Route>
            <Route path="/wallets">
              <PageTitle eyebrow="Bitcoin accounts" title="Wallets" description="Manage your Bitcoin wallets.">
                <button className="button button-primary" onClick={openImport}><Plus /> Import wallet</button>
              </PageTitle>
              {wallets.length ? <div className="wallet-grid">{wallets.map((wallet) => <section className="card wallet-card" key={wallet.id} data-testid={`card-wallet-${wallet.id}`}>
                <div className="wallet-avatar"><Bitcoin /></div><div className="wallet-info"><h3>{wallet.label}</h3><p title={wallet.address}>{wallet.address}</p><div className="wallet-meta"><span className="tag">{wallet.network}</span></div></div>
                <div style={{ display: 'grid', gap: 7 }}><button className="icon-button" aria-label={`Select ${wallet.label}`} onClick={() => { setSelectedId(wallet.id); setToast(`${wallet.label} selected`); }}><Check /></button><button className="icon-button" aria-label={`Remove ${wallet.label}`} onClick={() => { if (window.confirm(`Remove “${wallet.label}” from this device? This does not affect the Bitcoin address.`)) removeWallet(wallet.id); }}><Trash2 /></button></div>
              </section>)}</div> : <EmptyState icon={WalletIcon} title="No wallets yet" description="Import a Bitcoin address or connect UniSat to get started." action={<button className="button button-primary" onClick={openImport}><Plus /> Import wallet</button>} />}
              <div className="divider-label" style={{ marginTop: 28 }}>Connect a wallet</div>
              <div className="wallet-grid">
                <section className="card wallet-card"><div className="wallet-avatar"><KeyRound /></div><div className="wallet-info"><h3>UniSat wallet</h3><p>Connect UniSat to view balances and approve transactions.</p></div><button className="button button-quiet" disabled={connecting} onClick={() => window.unisat ? void connectSigner() : setModal('create')}>{connecting ? 'Connecting…' : 'Connect UniSat'}</button></section>
              </div>
            </Route>
            <Route path="/settings">
              <PageTitle eyebrow="Your preferences" title="Settings" description="Tune display and network preferences on this device." />
              <section className="card settings-section">
                <div className="section-head"><div><h2>Display</h2><span className="sub">Numbers and visual density</span></div><SlidersHorizontal size={16} color="#8bda9d" /></div>
                <div className="setting-row"><div><strong>Display unit</strong><span>Choose the Bitcoin denomination used for balances and amounts.</span></div><select className="select-control" value={displayUnit} onChange={(e) => { setDisplayUnit(e.target.value); setToast(`Display unit set to ${e.target.value}`); }}><option>BTC</option><option>sat</option></select></div>
                <div className="setting-row"><div><strong>Hide balances</strong><span>Mask amounts while keeping addresses visible.</span></div><button className={`toggle ${hideBalance ? 'on' : ''}`} aria-label="Toggle balance visibility" aria-pressed={hideBalance} onClick={() => setHideBalance(!hideBalance)} /></div>
                <div className="setting-row"><div><strong>Compact transaction rows</strong><span>Use a denser layout for on-chain receipts.</span></div><button className={`toggle ${settings.compact ? 'on' : ''}`} aria-label="Toggle compact transaction rows" aria-pressed={settings.compact} onClick={() => setSettings({ ...settings, compact: !settings.compact })} /></div>
              </section>
              <section className="card settings-section">
                <div className="section-head"><div><h2>Network</h2><span className="sub">Bitcoin chain information</span></div><Radio size={16} color="#8bda9d" /></div>
                <div className="setting-row"><div><strong>Bitcoin chain data</strong><span>{selectedWallet ? 'Live chain data from mempool.space.' : 'Import or connect a wallet to load Bitcoin activity.'}</span></div><span className={`status-pill ${tipHeight ? '' : 'status-muted'}`}>{tipHeight ? `Block ${tipHeight.toLocaleString()}` : 'Not synced'}</span></div>
                <div className="setting-row"><div><strong>Testnet visibility</strong><span>Show testnet as a selectable import network.</span></div><button className={`toggle ${settings.testnet ? 'on' : ''}`} aria-label="Toggle testnet visibility" aria-pressed={settings.testnet} onClick={() => setSettings({ ...settings, testnet: !settings.testnet })} /></div>
                <div className="setting-row"><div><strong>Exchange rates</strong><span>USD values use the current BTC exchange rate.</span></div><span className={`status-pill ${priceUsd ? '' : 'status-muted'}`}>{priceUsd ? formatUsd(priceUsd) : 'Unavailable'}</span></div>
              </section>
              <section className="card settings-section">
                <div className="section-head"><div><h2>Security & privacy</h2><span className="sub">Keep custody in your hands</span></div><ShieldCheck size={17} color="#8bda9d" /></div>
                <div className="setting-row"><div><strong>Local wallet references</strong><span>Stored in this browser only. Clearing site data removes saved references.</span></div><span className="status-pill">On device</span></div>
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

      {modal === 'import' && <div className="modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setModal(null); }}>
        <section className="modal" role="dialog" aria-modal="true" aria-labelledby="import-title">
        <div className="modal-header"><div><h2 id="import-title">Import wallet</h2><p>Balances and transactions update from the Bitcoin network.</p></div><button className="icon-button" onClick={() => setModal(null)} aria-label="Close dialog"><X /></button></div>
          <form onSubmit={importAddress}>
            <div className="field"><label htmlFor="wallet-label">Wallet label</label><input id="wallet-label" className="field-input" value={walletLabel} onChange={(e) => setWalletLabel(e.target.value)} placeholder="e.g. Cold storage" maxLength={36} /></div>
            <div className="field"><label htmlFor="wallet-address">Bitcoin address</label><textarea id="wallet-address" className="field-input" value={address} onChange={(e) => setAddress(e.target.value.trim())} placeholder="bc1…" rows={3} autoComplete="off" style={{ resize: 'vertical', lineHeight: 1.6 }} /><span className="field-hint">Supports legacy, SegWit, and Bech32 Bitcoin addresses.</span></div>
            <div className="field"><label htmlFor="wallet-network">Network</label><select id="wallet-network" className="field-select" value={network} onChange={(e) => setNetwork(e.target.value as Network)}><option value="bitcoin">Bitcoin mainnet</option><option value="testnet">Bitcoin testnet</option></select></div>
            <label className="privacy-consent"><input type="checkbox" checked={allowPublicLookup} onChange={(event) => setAllowPublicLookup(event.target.checked)} /><span>I understand this public address will be sent to mempool.space to look up its balance and on-chain transactions.</span></label>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 9 }}><button type="button" className="button button-quiet" onClick={() => { setModal(null); setAllowPublicLookup(false); }}>Cancel</button><button type="submit" className="button button-primary" disabled={!validAddress || !allowPublicLookup}><Plus /> Import wallet</button></div>
          </form>
        </section>
      </div>}

      {modal === 'create' && <div className="modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setModal(null); }}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="create-title">
        <div className="modal-header"><div><h2 id="create-title">Connect UniSat</h2><p>Create or import your wallet in UniSat, then connect it here.</p></div><button className="icon-button" onClick={() => setModal(null)} aria-label="Close dialog"><X /></button></div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 9 }}><button className="button button-quiet" disabled={connecting} onClick={() => setModal(null)}>Close</button><button className="button button-primary" disabled={connecting} onClick={() => void connectSigner()}>{connecting ? 'Connecting…' : 'Connect UniSat'} <ArrowUpRight /></button></div>
      </section></div>}

      {modal === 'review' && <div className="modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setModal(null); }}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="review-title">
        <div className="modal-header"><div><h2 id="review-title">Review transfer</h2><p>Approve in UniSat to send.</p></div><button className="icon-button" onClick={() => setModal(null)} aria-label="Close dialog"><X /></button></div>
        <div className="review-box">
          <div className="review-line"><span>Recipient</span><strong>{destination}</strong></div>
          <div className="review-line"><span>Amount</span><strong>{Number(amount).toFixed(8)} BTC</strong></div>
          <div className="review-line"><span>Current USD estimate</span><strong>{priceUsd == null ? 'Unavailable' : formatUsd(Number(amount) * priceUsd)}</strong></div>
          <div className="review-line"><span>Fee priority</span><strong>{feeRate}</strong></div>
          <div className="review-line"><span>Fee rate</span><strong>{feeEstimates ? `${feeRate === 'slow' ? feeEstimates.economyFee : feeRate === 'fast' ? feeEstimates.fastestFee : feeEstimates.halfHourFee} sat/vB` : 'Wallet will estimate'}</strong></div>
          <div className="review-line"><span>From address</span><strong>{selectedWallet ? shortAddress(selectedWallet.address) : 'No wallet selected'}</strong></div>
        </div>
        <div className="alert-warning">Approve the transaction in UniSat to send.</div>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}><button className="button button-quiet" disabled={sending} onClick={() => setModal(null)}>Edit transfer</button><button className="button button-primary" disabled={sending} onClick={() => void connectAndSend()}>{sending ? 'Waiting for wallet approval…' : 'Connect & send'} <ArrowUpRight /></button></div>
      </section></div>}
      {toast && <div className="toast" role="status" aria-live="polite">{toast}</div>}
    </div>
  );
}

export default App;
