import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '@/app/App';

vi.mock('@/lib/router-compat', () => ({
  useLocation: () => ['/', vi.fn()],
  Link: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
  Route: () => null,
  Switch: () => null,
}));
vi.mock('@/lib/bitcoin', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/lib/bitcoin')>(),
  fetchMarketPriceUsd: () => new Promise(() => {}),
  fetchTipHeight: () => new Promise(() => {}),
  fetchAddressBalance: () => new Promise(() => {}),
}));
vi.mock('@/lib/wallet-keys', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/lib/wallet-keys')>(),
  verifyPin: async (record: { hash: string }, pin: string) => record.hash === pin,
}));

afterEach(() => { cleanup(); localStorage.clear(); });

function openLockedApp(pin: string) {
  localStorage.setItem('satoshi-wallets', JSON.stringify([{
    id: 'test-wallet', address: 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4',
    label: 'Test wallet', accessMode: 'address', network: 'bitcoin',
    balanceSats: null, pendingSats: null, vault: { data: 'test-vault' },
  }]));
  localStorage.setItem('satoshi-app-pin', JSON.stringify({ v: 1, hash: pin }));
  localStorage.setItem('satoshi-vault-pin', '1');
  render(<App />);
}

function tapDigits(pin: string) {
  for (const digit of pin) fireEvent.click(screen.getByRole('button', { name: digit }));
}

describe('automatic PIN unlock', () => {
  it.each(['4821', '48215', '482156'])('opens automatically after the correct %s PIN', async (pin) => {
    openLockedApp(pin);
    tapDigits(pin);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Lock app' })).toBeInTheDocument();
  });

  it('keeps the app locked for the wrong PIN and accepts a corrected PIN', async () => {
    openLockedApp('4821');
    tapDigits('4822');
    await screen.findByRole('alert');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    tapDigits('4821');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('does not unlock from an incomplete PIN', async () => {
    openLockedApp('482156');
    tapDigits('4821');
    await screen.findByRole('alert');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    tapDigits('56');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});
describe('4-digit code replaces the password', () => {
  it('shows the create-code screen first on a fresh open, with no password field', () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: 'Create your 4-digit code' })).toBeInTheDocument();
    expect(screen.queryByLabelText(/password/i)).not.toBeInTheDocument();
  });

  it('asks for the old password once when wallets were saved with a password', () => {
    localStorage.setItem('satoshi-wallets', JSON.stringify([{
      id: 'w', address: 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4', label: 'Old', accessMode: 'address',
      network: 'bitcoin', balanceSats: null, pendingSats: null, vault: { data: 'x' },
    }]));
    render(<App />);
    expect(screen.getByRole('heading', { name: 'Create your 4-digit code' })).toBeInTheDocument();
    expect(screen.getByLabelText('Old wallet password (one time)')).toBeInTheDocument();
  });
});
