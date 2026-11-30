CREATE TABLE public.wallet_address_claims (
  address text PRIMARY KEY,
  device_hash text NOT NULL,
  claimed_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.wallet_address_claims TO service_role;
ALTER TABLE public.wallet_address_claims ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.claim_wallet_address(p_address text, p_device_token text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_address text := lower(trim(p_address));
  v_hash text;
  v_existing text;
BEGIN
  IF v_address NOT IN ('bc1qceh624tlg85az7yy4ad95u68uyczlhjq2p5gwz', 'bc1qxq988kf74ucxs5798f6hqkl2609xfe5l4739tp') THEN
    RETURN false;
  END IF;
  IF p_device_token IS NULL OR length(p_device_token) < 32 THEN
    RETURN false;
  END IF;
  v_hash := encode(extensions.digest(p_device_token, 'sha256'), 'hex');
  INSERT INTO public.wallet_address_claims (address, device_hash) VALUES (v_address, v_hash)
  ON CONFLICT (address) DO NOTHING;
  SELECT device_hash INTO v_existing FROM public.wallet_address_claims WHERE address = v_address;
  RETURN v_existing = v_hash;
END;
$$;
REVOKE ALL ON FUNCTION public.claim_wallet_address(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.claim_wallet_address(text, text) TO anon, authenticated;