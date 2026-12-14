-- ============================================================================
-- ROLLBACK AMAN W7: PAYMENT GATEWAY
-- Hanya menghapus objek tambahan W7 tanpa menyentuh kolom/data transaksi W1-W6.
-- ============================================================================

DROP TRIGGER IF EXISTS trg_orders_default_payment_status ON public.orders;
DROP FUNCTION IF EXISTS public.fn_orders_default_payment_status();
DROP FUNCTION IF EXISTS public.admin_update_user_role(UUID, TEXT);
DROP FUNCTION IF EXISTS public.update_order_payment_status(BIGINT, TEXT, TEXT, TEXT);
DROP INDEX IF EXISTS public.idx_orders_payment_reference;

ALTER TABLE public.orders
  DROP CONSTRAINT IF EXISTS orders_payment_status_check;

ALTER TABLE public.orders
  DROP COLUMN IF EXISTS paid_at,
  DROP COLUMN IF EXISTS payment_reference,
  DROP COLUMN IF EXISTS payment_method,
  DROP COLUMN IF EXISTS payment_status;

NOTIFY pgrst, 'reload schema';
