-- ============================================================================
-- FOOD RESCUE W7: PAYMENT GATEWAY (HYBRID MIDTRANS SNAP + SANDBOX)
-- ============================================================================
-- Prinsip Supabase Postgres Best Practices:
-- 1. Idempotent (ADD COLUMN IF NOT EXISTS) & backward-compatible dengan W1-W6.
-- 2. Tidak menghapus data pesanan atau kolom lama.
-- 3. Default TIMESTAMPTZ menggunakan now().
-- 4. CHECK constraint ketat untuk payment_status & payment_method.
-- 5. Partial index untuk pencarian payment_reference (webhook Midtrans).
-- 6. SECURITY DEFINER RPC dengan SET search_path = '' & validasi kepemilikan.
-- ============================================================================

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'unpaid',
  ADD COLUMN IF NOT EXISTS payment_method TEXT,
  ADD COLUMN IF NOT EXISTS payment_reference TEXT,
  ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ;

COMMENT ON COLUMN public.orders.payment_status IS 'Status pembayaran: unpaid, pending, paid, failed, expired, not_required';
COMMENT ON COLUMN public.orders.payment_method IS 'Metode pembayaran: qris, va_bca, va_bni, va_bri, gopay, midtrans_snap, cod';
COMMENT ON COLUMN public.orders.payment_reference IS 'Referensi transaksi unik untuk rekonsiliasi Midtrans / Simulasi';
COMMENT ON COLUMN public.orders.paid_at IS 'Waktu pembayaran diverifikasi lunas';

-- Set pesanan donasi lama (total_amount = 0) menjadi not_required secara aman
UPDATE public.orders
SET payment_status = 'not_required'
WHERE total_amount <= 0 AND payment_status = 'unpaid';

-- Trigger otomatis untuk pesanan donasi baru (total_amount <= 0) agar tidak tercatat 'unpaid'
CREATE OR REPLACE FUNCTION public.fn_orders_default_payment_status()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF COALESCE(NEW.total_amount, 0) <= 0 AND NEW.payment_status = 'unpaid' THEN
    NEW.payment_status := 'not_required';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_orders_default_payment_status ON public.orders;
CREATE TRIGGER trg_orders_default_payment_status
  BEFORE INSERT ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_orders_default_payment_status();

-- CHECK constraint untuk payment_status (idempotent)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'orders_payment_status_check'
      AND conrelid = 'public.orders'::regclass
  ) THEN
    ALTER TABLE public.orders
      ADD CONSTRAINT orders_payment_status_check
      CHECK (payment_status IN ('unpaid', 'pending', 'paid', 'failed', 'expired', 'not_required'));
  END IF;
END $$;

-- Partial index pada payment_reference untuk lookup webhook cepat
CREATE INDEX IF NOT EXISTS idx_orders_payment_reference
  ON public.orders (payment_reference)
  WHERE payment_reference IS NOT NULL;

-- RPC Aman: Pembaruan Status Pembayaran Pesanan (Zero-Trust)
CREATE OR REPLACE FUNCTION public.update_order_payment_status(
  p_order_id BIGINT,
  p_payment_status TEXT,
  p_payment_method TEXT DEFAULT NULL,
  p_payment_reference TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID := (SELECT auth.uid());
  v_user_role TEXT;
  v_order RECORD;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED: Sesi tidak valid.' USING ERRCODE = '28000';
  END IF;

  IF p_payment_status NOT IN ('unpaid', 'pending', 'paid', 'failed', 'expired', 'not_required') THEN
    RAISE EXCEPTION 'INVALID_ARGUMENT: Status pembayaran tidak valid.' USING ERRCODE = '22023';
  END IF;

  SELECT role INTO v_user_role FROM public.users WHERE id = v_user_id;

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Pesanan tidak ditemukan.' USING ERRCODE = 'P0002';
  END IF;

  IF v_order.buyer_id <> v_user_id AND COALESCE(v_user_role, '') <> 'admin' THEN
    RAISE EXCEPTION 'FORBIDDEN: Anda tidak berwenang memperbarui pembayaran pesanan ini.' USING ERRCODE = '42501';
  END IF;

  IF v_order.status = 'cancelled' THEN
    RAISE EXCEPTION 'CONFLICT: Pesanan sudah dibatalkan.' USING ERRCODE = '23514';
  END IF;

  -- Cegah downgrade atau penimpaan pesanan yang sudah lunas / donasi gratis
  IF v_order.payment_status IN ('paid', 'not_required') THEN
    RAISE EXCEPTION 'CONFLICT: Status pembayaran pesanan ini sudah final (%).', v_order.payment_status USING ERRCODE = '23514';
  END IF;

  -- Validasi metode pembayaran yang diizinkan
  IF p_payment_method IS NOT NULL AND p_payment_method NOT IN ('qris', 'va_bca', 'va_bni', 'va_bri', 'gopay', 'midtrans_snap', 'cod') THEN
    RAISE EXCEPTION 'INVALID_ARGUMENT: Metode pembayaran tidak valid.' USING ERRCODE = '22023';
  END IF;

  -- COD tidak boleh langsung ditandai 'paid' oleh buyer (harus 'pending' sampai dibayar tunai/dikonfirmasi admin)
  IF p_payment_method = 'cod' AND p_payment_status = 'paid' AND COALESCE(v_user_role, '') <> 'admin' THEN
    RAISE EXCEPTION 'FORBIDDEN: Metode COD hanya dapat berstatus pending dari sisi peternak.' USING ERRCODE = '42501';
  END IF;

  -- Jika mode Production DB diaktifkan (ALTER DATABASE postgres SET app.payment_production_mode = 'true'),
  -- buyer non-admin dilarang menandai 'paid' langsung (harus melalui webhook Midtrans / service_role atau admin)
  IF p_payment_status = 'paid'
     AND COALESCE(v_user_role, '') <> 'admin'
     AND COALESCE(current_setting('app.payment_production_mode', true), 'false') = 'true' THEN
    RAISE EXCEPTION 'FORBIDDEN: Verifikasi pembayaran lunas pada mode produksi hanya melalui webhook resmi.' USING ERRCODE = '42501';
  END IF;

  UPDATE public.orders
  SET
    payment_status = p_payment_status,
    payment_method = COALESCE(p_payment_method, payment_method),
    payment_reference = COALESCE(p_payment_reference, payment_reference),
    paid_at = CASE WHEN p_payment_status = 'paid' THEN now() ELSE paid_at END,
    updated_at = now()
  WHERE id = p_order_id;

  RETURN jsonb_build_object(
    'success', true,
    'order_id', p_order_id,
    'payment_status', p_payment_status,
    'payment_reference', COALESCE(p_payment_reference, v_order.payment_reference)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.update_order_payment_status(BIGINT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_order_payment_status(BIGINT, TEXT, TEXT, TEXT) TO authenticated;

-- RPC Aman Khusus Admin: Mengubah Role Pengguna (mengatasi REVOKE UPDATE role)
CREATE OR REPLACE FUNCTION public.admin_update_user_role(
  p_target_user_id UUID,
  p_new_role TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_admin_id UUID := (SELECT auth.uid());
  v_admin_role TEXT;
BEGIN
  IF v_admin_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED: Sesi tidak valid.' USING ERRCODE = '28000';
  END IF;

  SELECT role INTO v_admin_role FROM public.users WHERE id = v_admin_id;
  IF COALESCE(v_admin_role, '') <> 'admin' THEN
    RAISE EXCEPTION 'FORBIDDEN: Hanya administrator yang berwenang mengubah role pengguna.' USING ERRCODE = '42501';
  END IF;

  IF p_new_role NOT IN ('buyer', 'seller', 'courier', 'admin') THEN
    RAISE EXCEPTION 'INVALID_ARGUMENT: Role target tidak sah.' USING ERRCODE = '22023';
  END IF;

  IF p_target_user_id = v_admin_id AND p_new_role <> 'admin' THEN
    RAISE EXCEPTION 'FORBIDDEN: Administrator tidak diperbolehkan menurunkan role akunnya sendiri.' USING ERRCODE = '42501';
  END IF;

  UPDATE public.users
  SET role = p_new_role, updated_at = now()
  WHERE id = p_target_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Pengguna tidak ditemukan.' USING ERRCODE = 'P0002';
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'user_id', p_target_user_id,
    'role', p_new_role
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_user_role(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_update_user_role(UUID, TEXT) TO authenticated;

-- Refresh schema cache PostgREST
NOTIFY pgrst, 'reload schema';
