-- Pôle Nord Acte 2 — schéma billetterie (référence alignée sur types.ts)

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TYPE public.app_role AS ENUM ('admin');

CREATE TABLE public.tickets (
  code text PRIMARY KEY,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'pending_validation', 'issued', 'scanned')),
  provider text CHECK (provider IN ('wave', 'orange', 'mtn', 'moov')),
  phone text,
  amount integer,
  transaction_ref text,
  deposit_proof_url text,
  client_token uuid,
  qr_secret text,
  qr_signature text,
  qr_code text,
  requested_at timestamptz,
  validated_at timestamptz,
  validated_by uuid,
  rejected_at timestamptz,
  rejection_reason text,
  issued_at timestamptz,
  scanned_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.activity_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type text NOT NULL,
  message text NOT NULL,
  user_email text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role = _role
  );
$$;

-- Seed 200 billets PNACT2-0001 … PNACT2-0200
INSERT INTO public.tickets (code, status)
SELECT 'PNACT2-' || lpad(g::text, 4, '0'), 'pending'
FROM generate_series(1, 200) AS g
ON CONFLICT (code) DO NOTHING;

-- RLS
ALTER TABLE public.tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

CREATE POLICY tickets_admin_all ON public.tickets
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY activity_logs_admin ON public.activity_logs
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY user_roles_self ON public.user_roles
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

-- Storage bucket pour captures de dépôt (à créer aussi dans le dashboard)
-- deposit-proofs : upload anon, lecture signed URL admin uniquement
