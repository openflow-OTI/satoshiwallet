CREATE OR REPLACE FUNCTION public.release_wallet_address(p_address text, p_device_token text)
 RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'extensions'
AS $function$
DECLARE v_rows int;
BEGIN
  IF p_device_token IS NULL OR length(p_device_token) < 32 THEN RETURN false; END IF;
  DELETE FROM public.wallet_address_claims
   WHERE address = lower(trim(p_address))
     AND device_hash = encode(extensions.digest(p_device_token, 'sha256'), 'hex');
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RETURN v_rows = 1;
END;
$function$;
REVOKE ALL ON FUNCTION public.release_wallet_address(text, text) FROM public;
GRANT EXECUTE ON FUNCTION public.release_wallet_address(text, text) TO anon, authenticated;