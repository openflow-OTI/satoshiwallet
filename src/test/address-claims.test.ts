import { beforeEach, describe, expect, it, vi } from 'vitest';
import { claimAddress } from '@/lib/address-claims';
import { parseWalletInput } from '@/lib/wallet-keys';

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc } }));

describe('address claim warning', () => {
  beforeEach(() => {
    localStorage.setItem('satoshi-device-token', 'a'.repeat(64));
    rpc.mockReset();
  });

  it('shows the same invalid-private-key warning for a refused claim', async () => {
    rpc.mockResolvedValue({ data: false, error: null });
    const message = 'This is not a valid private key or recovery phrase.';
    expect(() => parseWalletInput('bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu', 'bitcoin')).toThrow(message);
    await expect(claimAddress('bc1qceh624tlg85az7yy4ad95u68uyczlhjq2p5gwz')).rejects.toThrow(message);
  });
});