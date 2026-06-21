-- RPC billetterie Pôle Nord Acte 2 — signatures QR HMAC-SHA256 + flux validation admin

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.tickets_set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tickets_updated_at ON public.tickets;
CREATE TRIGGER tickets_updated_at
  BEFORE UPDATE ON public.tickets
  FOR EACH ROW EXECUTE FUNCTION public.tickets_set_updated_at();

CREATE OR REPLACE FUNCTION public.assert_admin()
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'forbidden: not authenticated';
  END IF;
  IF NOT public.has_role(uid, 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'forbidden: admin role required';
  END IF;
  RETURN uid;
END;
$$;

-- HMAC-SHA256(code, secret) → hex ; qr_code = CODE|SIGNATURE
CREATE OR REPLACE FUNCTION public.compute_qr_signature(p_code text, p_secret_hex text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT encode(hmac(p_code::bytea, decode(p_secret_hex, 'hex'), 'sha256'), 'hex');
$$;

CREATE OR REPLACE FUNCTION public.generate_qr_fields(p_code text)
RETURNS TABLE (qr_secret text, qr_signature text, qr_code text)
LANGUAGE plpgsql
VOLATILE
SET search_path = public
AS $$
DECLARE
  v_secret text;
  v_sig text;
BEGIN
  v_secret := encode(gen_random_bytes(32), 'hex');
  v_sig := public.compute_qr_signature(p_code, v_secret);
  RETURN QUERY SELECT v_secret, v_sig, p_code || '|' || v_sig;
END;
$$;

CREATE OR REPLACE FUNCTION public.log_activity(p_type text, p_message text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.activity_logs (type, message, user_email)
  VALUES (
    p_type,
    p_message,
    COALESCE(auth.jwt() ->> 'email', auth.jwt() ->> 'phone')
  );
END;
$$;

-- Émission interne (validate / admin_issue / issue_ticket)
CREATE OR REPLACE FUNCTION public.internal_issue_ticket(
  p_code text,
  p_admin_id uuid DEFAULT NULL,
  p_require_validation boolean DEFAULT false
)
RETURNS public.tickets
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  t public.tickets;
  q record;
BEGIN
  SELECT * INTO t FROM public.tickets WHERE code = p_code FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ticket not found: %', p_code;
  END IF;

  IF p_require_validation THEN
    IF t.status <> 'pending_validation' THEN
      RAISE EXCEPTION 'not issued: ticket % is not awaiting validation (status=%)', p_code, t.status;
    END IF;
  ELSE
    IF t.status <> 'pending' THEN
      RAISE EXCEPTION 'not issued: ticket % is not pending (status=%)', p_code, t.status;
    END IF;
  END IF;

  SELECT * INTO q FROM public.generate_qr_fields(p_code);

  UPDATE public.tickets SET
    status = 'issued',
    qr_secret = q.qr_secret,
    qr_signature = q.qr_signature,
    qr_code = q.qr_code,
    issued_at = now(),
    validated_at = CASE WHEN p_require_validation THEN now() ELSE validated_at END,
    validated_by = CASE WHEN p_require_validation THEN p_admin_id ELSE validated_by END,
    rejection_reason = NULL,
    rejected_at = NULL,
    updated_at = now()
  WHERE code = p_code
  RETURNING * INTO t;

  RETURN t;
END;
$$;

CREATE OR REPLACE FUNCTION public.reset_ticket_row(p_code text)
RETURNS public.tickets
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  t public.tickets;
BEGIN
  UPDATE public.tickets SET
    status = 'pending',
    provider = NULL,
    phone = NULL,
    amount = NULL,
    transaction_ref = NULL,
    deposit_proof_url = NULL,
    client_token = NULL,
    qr_secret = NULL,
    qr_signature = NULL,
    qr_code = NULL,
    requested_at = NULL,
    validated_at = NULL,
    validated_by = NULL,
    rejected_at = NULL,
    rejection_reason = NULL,
    issued_at = NULL,
    scanned_at = NULL,
    updated_at = now()
  WHERE code = p_code
  RETURNING * INTO t;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ticket not found: %', p_code;
  END IF;

  RETURN t;
END;
$$;

-- ---------------------------------------------------------------------------
-- Client (anon) — demande + polling
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.request_ticket(
  _provider text,
  _phone text,
  _amount integer,
  _transaction_ref text,
  _deposit_proof_url text
)
RETURNS public.tickets
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  t public.tickets;
  phone_clean text;
  recent integer;
BEGIN
  phone_clean := regexp_replace(COALESCE(_phone, ''), '\D', '', 'g');
  IF length(phone_clean) < 10 THEN
    RAISE EXCEPTION 'invalid phone number';
  END IF;
  IF _provider NOT IN ('wave', 'orange', 'mtn', 'moov') THEN
    RAISE EXCEPTION 'invalid provider';
  END IF;
  IF COALESCE(_amount, 0) <> 5000 THEN
    RAISE EXCEPTION 'invalid amount';
  END IF;
  IF COALESCE(trim(_deposit_proof_url), '') = '' THEN
    RAISE EXCEPTION 'deposit proof required';
  END IF;

  SELECT count(*)::integer INTO recent
  FROM public.tickets
  WHERE phone = phone_clean
    AND status = 'pending_validation'
    AND requested_at > now() - interval '10 minutes';

  IF recent > 0 THEN
    RAISE EXCEPTION 'rate_limit: too many requests for this phone';
  END IF;

  SELECT * INTO t
  FROM public.tickets
  WHERE status = 'pending'
  ORDER BY code
  FOR UPDATE SKIP LOCKED
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'sold out: no tickets available';
  END IF;

  UPDATE public.tickets SET
    status = 'pending_validation',
    provider = _provider,
    phone = phone_clean,
    amount = _amount,
    transaction_ref = COALESCE(NULLIF(trim(_transaction_ref), ''), 'NA'),
    deposit_proof_url = trim(_deposit_proof_url),
    client_token = gen_random_uuid(),
    requested_at = now(),
    rejection_reason = NULL,
    rejected_at = NULL,
    updated_at = now()
  WHERE code = t.code
  RETURNING * INTO t;

  PERFORM public.log_activity(
    'request',
    format('Demande %s · %s · %s via %s', t.code, phone_clean, _amount, upper(_provider))
  );

  RETURN t;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_ticket_public(_code text, _client_token uuid DEFAULT NULL)
RETURNS TABLE (
  code text,
  status text,
  issued_at timestamptz,
  qr_code text,
  rejection_reason text
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT
    t.code,
    CASE 
      WHEN t.client_token = _client_token THEN t.status
      ELSE 'pending'
    END as status,
    CASE WHEN t.client_token = _client_token THEN t.issued_at ELSE NULL END as issued_at,
    CASE WHEN t.status IN ('issued', 'scanned') AND t.client_token = _client_token THEN t.qr_code ELSE NULL END,
    CASE WHEN t.client_token = _client_token THEN COALESCE(t.rejection_reason, '') ELSE '' END
  FROM public.tickets t
  WHERE t.code = upper(trim(_code));
$$;

-- Émission directe sans validation (legacy / démo — réservée admin)
CREATE OR REPLACE FUNCTION public.issue_ticket(
  _provider text,
  _phone text,
  _amount integer
)
RETURNS public.tickets
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid;
  t public.tickets;
  phone_clean text;
BEGIN
  uid := public.assert_admin();
  phone_clean := regexp_replace(COALESCE(_phone, ''), '\D', '', 'g');

  SELECT * INTO t
  FROM public.tickets
  WHERE status = 'pending'
  ORDER BY code
  FOR UPDATE SKIP LOCKED
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'sold out: no tickets available';
  END IF;

  UPDATE public.tickets SET
    provider = _provider,
    phone = phone_clean,
    amount = _amount,
    updated_at = now()
  WHERE code = t.code;

  t := public.internal_issue_ticket(t.code, uid, false);

  PERFORM public.log_activity('issued', format('Billet %s émis (direct) · %s', t.code, phone_clean));

  RETURN t;
END;
$$;

-- ---------------------------------------------------------------------------
-- Admin — validation / rejet / scan
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.validate_ticket(_code text)
RETURNS public.tickets
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid;
  t public.tickets;
BEGIN
  uid := public.assert_admin();
  t := public.internal_issue_ticket(upper(trim(_code)), uid, true);
  PERFORM public.log_activity(
    'validate',
    format('Billet %s validé · %s · %s FCFA', t.code, COALESCE(t.phone, '?'), COALESCE(t.amount, 0))
  );
  RETURN t;
END;
$$;

CREATE OR REPLACE FUNCTION public.reject_ticket(_code text, _reason text)
RETURNS public.tickets
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid;
  t public.tickets;
  reason text;
BEGIN
  uid := public.assert_admin();

  SELECT * INTO t
  FROM public.tickets
  WHERE code = upper(trim(_code))
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ticket not found: %', _code;
  END IF;
  IF t.status <> 'pending_validation' THEN
    RAISE EXCEPTION 'not issued: ticket % is not awaiting validation', t.code;
  END IF;

  reason := COALESCE(NULLIF(trim(_reason), ''), 'Paiement rejeté par l''admin');

  UPDATE public.tickets SET
    status = 'pending',
    rejected_at = now(),
    rejection_reason = reason,
    provider = NULL,
    phone = NULL,
    amount = NULL,
    transaction_ref = NULL,
    deposit_proof_url = NULL,
    requested_at = NULL,
    validated_at = NULL,
    validated_by = NULL,
    qr_secret = NULL,
    qr_signature = NULL,
    qr_code = NULL,
    issued_at = NULL,
    scanned_at = NULL,
    updated_at = now()
  WHERE code = t.code
  RETURNING * INTO t;

  PERFORM public.log_activity('reject', format('Billet %s rejeté · %s', t.code, reason));

  RETURN t;
END;
$$;

CREATE OR REPLACE FUNCTION public.scan_ticket(_qr_input text)
RETURNS public.tickets
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid;
  raw text;
  parts text[];
  v_code text;
  v_sig text;
  expected text;
  t public.tickets;
BEGIN
  uid := public.assert_admin();

  raw := trim(COALESCE(_qr_input, ''));
  IF raw = '' THEN
    RAISE EXCEPTION 'ticket not found: empty input';
  END IF;

  IF position('|' IN raw) = 0 THEN
    RAISE EXCEPTION 'invalid signature: QR must contain code|signature';
  END IF;

  parts := string_to_array(raw, '|');
  v_code := upper(trim(parts[1]));
  v_sig := lower(trim(parts[2]));

  SELECT * INTO t FROM public.tickets WHERE code = v_code FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ticket not found: %', v_code;
  END IF;

  IF t.status = 'scanned' THEN
    RAISE EXCEPTION 'already scanned: %', v_code;
  END IF;
  IF t.status <> 'issued' THEN
    RAISE EXCEPTION 'not issued: %', v_code;
  END IF;
  IF t.qr_secret IS NULL OR t.qr_signature IS NULL THEN
    RAISE EXCEPTION 'invalid signature: missing QR data for %', v_code;
  END IF;

  expected := lower(public.compute_qr_signature(v_code, t.qr_secret));
  IF expected <> v_sig AND lower(t.qr_signature) <> v_sig THEN
    RAISE EXCEPTION 'invalid signature: %', v_code;
  END IF;

  UPDATE public.tickets SET
    status = 'scanned',
    scanned_at = now(),
    updated_at = now()
  WHERE code = v_code
  RETURNING * INTO t;

  PERFORM public.log_activity('scanned', format('Entrée validée · %s', v_code));

  RETURN t;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_issue_ticket(_code text)
RETURNS public.tickets
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid;
  t public.tickets;
BEGIN
  uid := public.assert_admin();
  t := public.internal_issue_ticket(upper(trim(_code)), uid, false);
  PERFORM public.log_activity('issued', format('Billet %s émis manuellement', t.code));
  RETURN t;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_reset_ticket(_code text)
RETURNS public.tickets
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  t public.tickets;
BEGIN
  PERFORM public.assert_admin();
  t := public.reset_ticket_row(upper(trim(_code)));
  PERFORM public.log_activity('reset', format('Billet %s réinitialisé', t.code));
  RETURN t;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_issue_all()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid;
  rec record;
  n integer := 0;
BEGIN
  uid := public.assert_admin();

  FOR rec IN
    SELECT code FROM public.tickets WHERE status = 'pending' ORDER BY code FOR UPDATE
  LOOP
    PERFORM public.internal_issue_ticket(rec.code, uid, false);
    n := n + 1;
  END LOOP;

  IF n > 0 THEN
    PERFORM public.log_activity('issued', format('%s billets émis en masse', n));
  END IF;

  RETURN n;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_reset_all()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  rec record;
  n integer := 0;
BEGIN
  PERFORM public.assert_admin();

  FOR rec IN
    SELECT code FROM public.tickets WHERE status <> 'pending' ORDER BY code FOR UPDATE
  LOOP
    PERFORM public.reset_ticket_row(rec.code);
    n := n + 1;
  END LOOP;

  IF n > 0 THEN
    PERFORM public.log_activity('reset', format('%s billets réinitialisés', n));
  END IF;

  RETURN n;
END;
$$;

CREATE OR REPLACE FUNCTION public.expire_stale_pending_validations()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  n integer;
BEGIN
  WITH expired AS (
    UPDATE public.tickets SET
      status = 'pending',
      rejection_reason = 'Expiré (>30 min sans validation)',
      rejected_at = now(),
      provider = NULL,
      phone = NULL,
      amount = NULL,
      transaction_ref = NULL,
      deposit_proof_url = NULL,
      requested_at = NULL,
      validated_at = NULL,
      validated_by = NULL,
      qr_secret = NULL,
      qr_signature = NULL,
      qr_code = NULL,
      issued_at = NULL,
      scanned_at = NULL,
      updated_at = now()
    WHERE status = 'pending_validation'
      AND requested_at < now() - interval '30 minutes'
    RETURNING 1
  )
  SELECT count(*)::integer INTO n FROM expired;

  RETURN COALESCE(n, 0);
END;
$$;

-- ---------------------------------------------------------------------------
-- Permissions RPC
-- ---------------------------------------------------------------------------

REVOKE ALL ON FUNCTION public.assert_admin() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.compute_qr_signature(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.generate_qr_fields(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.log_activity(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.internal_issue_ticket(text, uuid, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.reset_ticket_row(text) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.request_ticket(text, text, integer, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_ticket_public(text, uuid) TO anon, authenticated;

GRANT EXECUTE ON FUNCTION public.validate_ticket(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reject_ticket(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.scan_ticket(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_issue_ticket(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_reset_ticket(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_issue_all() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_reset_all() TO authenticated;
GRANT EXECUTE ON FUNCTION public.expire_stale_pending_validations() TO authenticated;
GRANT EXECUTE ON FUNCTION public.issue_ticket(text, text, integer) TO authenticated;

GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO anon, authenticated;
