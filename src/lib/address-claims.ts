// One-time claim for the owner's address-only wallets: the first device to open one keeps it.
import { supabase } from '@/integrations/supabase/client';

const DEVICE_TOKEN_KEY = 'satoshi-device-token';

function deviceToken() {
  let token = localStorage.getItem(DEVICE_TOKEN_KEY);
  if (!token) {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    token = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(DEVICE_TOKEN_KEY, token);
  }
  return token;
}

export async function claimAddress(address: string) {
  const { data, error } = await supabase.rpc('claim_wallet_address', { p_address: address, p_device_token: deviceToken() });
  if (error) throw new Error('This wallet could not be checked right now. Try again.');
  if (data !== true) throw new Error('This is not a valid private key or recovery phrase.');
}
