export const PAYZAPI_API_BASE_URL = 'https://matrix-admin-rho.vercel.app';

export type PayzapiOrderStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'failed'
  | 'expired'
  | 'cancelled';

export interface PayzapiOrder {
  clientOrderId: string;
  payableAmount: number;
  qrCode: string | null;
  upiLink: string | null;
  checkoutUrl: string | null;
  status: PayzapiOrderStatus;
}

export interface PayzapiOrderStatusResponse {
  clientOrderId: string;
  status: PayzapiOrderStatus;
  payableAmount?: number;
  points?: number;
  message?: string;
}

function asRecord(val: unknown): Record<string, unknown> | null {
  return val && typeof val === 'object' && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : null;
}

function pickString(source: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const val = source[key];
    if (typeof val === 'string' && val.trim()) {
      return val.trim();
    }
  }
  return '';
}

function pickFiniteNumber(source: Record<string, unknown>, keys: string[]): number | undefined {
  for (const key of keys) {
    const val = source[key];
    if (typeof val === 'number' && Number.isFinite(val)) return val;
    if (typeof val === 'string' && val.trim()) {
      const parsed = Number(val.trim());
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return undefined;
}

export function normalizePayzapiStatus(raw: unknown): PayzapiOrderStatus {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (s === 'approved' || s === 'paid' || s === 'success' || s === 'completed') {
    return 'approved';
  }
  if (s === 'rejected') return 'rejected';
  if (s === 'failed' || s === 'error') return 'failed';
  if (s === 'expired' || s === 'timeout') return 'expired';
  if (s === 'cancelled' || s === 'canceled') return 'cancelled';
  return 'pending';
}

export function sanitizePayzapiQrSrc(raw?: string | null): string | null {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) return null;
  if (/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(trimmed)) {
    return trimmed;
  }
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return trimmed;
      }
    } catch {
      return null;
    }
  }
  return null;
}

export function sanitizePayzapiUpiLink(raw?: string | null): string | null {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) return null;
  if (/^(javascript|data|vbscript|file):/i.test(trimmed)) return null;
  if (/^upi:\/\//i.test(trimmed)) {
    return trimmed;
  }
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return trimmed;
      }
    } catch {
      return null;
    }
  }
  return null;
}

export function sanitizePayzapiCheckoutUrl(raw?: string | null): string | null {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) return null;
  if (/^(javascript|data|vbscript|file):/i.test(trimmed)) return null;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return trimmed;
      }
    } catch {
      return null;
    }
  }
  return null;
}

export function formatExactInr(amount: number): string {
  if (!Number.isFinite(amount)) return '₹0';
  const hasDecimals = Math.abs(amount - Math.round(amount)) > 1e-6;
  return hasDecimals ? `₹${amount.toFixed(2)}` : `₹${Math.round(amount)}`;
}

export function parsePayzapiCreateOrderResponse(
  payload: unknown,
  fallbackAmount: number,
): PayzapiOrder {
  const root = asRecord(payload) || {};
  const nested = asRecord(root.order) || asRecord(root.data) || root;

  const clientOrderId =
    pickString(nested, ['clientOrderId', 'client_order_id', 'orderId', 'order_id', 'id']) ||
    pickString(root, ['clientOrderId', 'client_order_id', 'orderId', 'order_id', 'id']);

  if (!clientOrderId) {
    throw new Error('Payment gateway did not return an order ID. Please try again.');
  }

  const payableAmount =
    pickFiniteNumber(nested, ['payable_amount', 'payableAmount', 'amount']) ??
    pickFiniteNumber(root, ['payable_amount', 'payableAmount', 'amount']) ??
    fallbackAmount;

  const qrRaw =
    pickString(nested, ['qr_code', 'qrCode', 'qr']) ||
    pickString(root, ['qr_code', 'qrCode', 'qr']);
  const upiRaw =
    pickString(nested, ['upi_link', 'upiLink']) ||
    pickString(root, ['upi_link', 'upiLink']);
  const checkoutRaw =
    pickString(nested, ['checkout_url', 'checkoutUrl', 'payment_url', 'paymentUrl']) ||
    pickString(root, ['checkout_url', 'checkoutUrl', 'payment_url', 'paymentUrl']);

  const statusRaw = nested.status ?? root.status ?? 'pending';

  return {
    clientOrderId,
    payableAmount,
    qrCode: sanitizePayzapiQrSrc(qrRaw),
    upiLink: sanitizePayzapiUpiLink(upiRaw),
    checkoutUrl: sanitizePayzapiCheckoutUrl(checkoutRaw),
    status: normalizePayzapiStatus(statusRaw),
  };
}

export function parsePayzapiOrderStatusResponse(
  payload: unknown,
  fallbackOrderId: string,
): PayzapiOrderStatusResponse {
  const root = asRecord(payload) || {};
  const nested = asRecord(root.order) || asRecord(root.data) || root;

  const rawStatus = nested.status ?? root.status ?? 'pending';
  const status = normalizePayzapiStatus(rawStatus);

  return {
    clientOrderId:
      pickString(nested, ['clientOrderId', 'client_order_id', 'orderId', 'order_id', 'id']) ||
      pickString(root, ['clientOrderId', 'client_order_id', 'orderId', 'order_id', 'id']) ||
      fallbackOrderId,
    status,
    payableAmount:
      pickFiniteNumber(nested, ['payable_amount', 'payableAmount', 'amount']) ??
      pickFiniteNumber(root, ['payable_amount', 'payableAmount', 'amount']),
    points:
      pickFiniteNumber(nested, ['points', 'pointsCredited', 'points_credited']) ??
      pickFiniteNumber(root, ['points', 'pointsCredited', 'points_credited']),
    message:
      pickString(nested, ['message', 'adminNote', 'reason']) ||
      pickString(root, ['message', 'adminNote', 'reason']) ||
      undefined,
  };
}

export async function createPayzapiOrder(params: {
  idToken: string;
  amount: number;
  paymentProvider?: string;
}): Promise<PayzapiOrder> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 20_000);
  try {
    const res = await fetch(`${PAYZAPI_API_BASE_URL}/api/payzapi/create-order`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.idToken}`,
      },
      body: JSON.stringify({
        amount: params.amount,
        payment_provider: params.paymentProvider || 'fampay',
      }),
      signal: controller.signal,
    });

    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok) {
      const msg =
        (data && typeof data.error === 'string' && data.error) ||
        (data && typeof data.message === 'string' && data.message) ||
        `Unable to start instant payment (HTTP ${res.status}).`;
      throw new Error(msg);
    }

    return parsePayzapiCreateOrderResponse(data, params.amount);
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Instant payment request timed out. Please try again or use Manual QR.');
    }
    if (err instanceof Error) throw err;
    throw new Error('Unable to connect to instant payment server. Please try again.');
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export async function fetchPayzapiOrderStatus(params: {
  idToken: string;
  clientOrderId: string;
}): Promise<PayzapiOrderStatusResponse> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 12_000);
  try {
    const res = await fetch(
      `${PAYZAPI_API_BASE_URL}/api/payzapi/order/${encodeURIComponent(params.clientOrderId)}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${params.idToken}`,
        },
        signal: controller.signal,
      },
    );

    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok) {
      const msg =
        (data && typeof data.error === 'string' && data.error) ||
        (data && typeof data.message === 'string' && data.message) ||
        `Failed to check order status (HTTP ${res.status}).`;
      throw new Error(msg);
    }

    return parsePayzapiOrderStatusResponse(data, params.clientOrderId);
  } finally {
    window.clearTimeout(timeoutId);
  }
}
