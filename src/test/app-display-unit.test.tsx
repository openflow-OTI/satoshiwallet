import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '@/app/App';

vi.mock('@/lib/router-compat', () => ({
  useLocation: () => ['/', vi.fn()],
  Link: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
  Route: ({ children, path }: { children: React.ReactNode; path: string }) => path === '/' || path === '/settings' ? <>{children}</> : null,
  Switch: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock('@/lib/bitcoin', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/lib/bitcoin')>(),
  fetchMarketPriceUsd: async () => 100_000,
  fetchTipHeight: async () => 900_000,
  fetchAddressBalance: async () => ({ balanceSats: 125_000_000, pendingSats: 0, transactionCount: 0 }),
  fetchTransactionPage: async () => [],
  fetchFeeEstimates: async () => ({ fastestFee: 3, halfHourFee: 2, hourFee: 1, economyFee: 1 }),
}));
vi.mock('@/lib/wallet-keys', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/lib/wallet-keys')>(),
  verifyPin: async (_record: unknown, pin: string) => pin === '4821',
  decryptSecret: async () => ({ kind: 'address', value: 'test-address' }),
}));

afterEach(() => { cleanup(); localStorage.clear(); });

async function openApp() {
  localStorage.setItem('satoshi-wallets', JSON.stringify([{
    id: 'test-wallet', address: 'test-address', label: 'Test wallet', accessMode: 'address',
    network: 'bitcoin', balanceSats: 125_000_000, pendingSats: 0, vault: { data: 'test-vault' },
  }]));
  localStorage.setItem('satoshi-app-pin', JSON.stringify({ v: 1, hash: 'test' }));
  localStorage.setItem('satoshi-vault-pin', '1');
  render(<App />);
  for (const digit of '4821') fireEvent.click(screen.getByRole('button', { name: digit }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
}

describe('dashboard display unit', () => {
  it('converts the selected wallet balance to USD and saves the choice', async () => {
    await openApp();
    fireEvent.change(screen.getByRole('combobox', { name: 'Display unit' }), { target: { value: 'USD' } });
    await waitFor(() => expect(screen.getByTestId('text-wallet-balance').textContent).toBe('$125,000.00USD'));
    expect(localStorage.getItem('satoshi-display-unit')).toBe('USD');
  });

  it('restores USD on reopening and still hides the balance', async () => {
    localStorage.setItem('satoshi-display-unit', 'USD');
    await openApp();
    await waitFor(() => expect(screen.getByTestId('text-wallet-balance').textContent).toBe('$125,000.00USD'));
    fireEvent.click(screen.getByRole('button', { name: 'Hide balance' }));
    expect(screen.getByTestId('text-wallet-balance')).not.toHaveTextContent('$125,000.00');
    expect(localStorage.getItem('satoshi-hide-balance')).toBe('true');
  });
});