export const MANUAL_PAYMENT_METHODS = ['kpay', 'wavepay', 'bank_transfer'] as const;
export type ManualPaymentMethod = typeof MANUAL_PAYMENT_METHODS[number];

export const MAX_PAYMENT_PROOF_BYTES = 5 * 1024 * 1024;
export const PAYMENT_CURRENCY = 'MMK';

export function normalizePaymentMethod(value: unknown): ManualPaymentMethod | null {
  if (typeof value !== 'string') return null;
  const aliases: Record<string, ManualPaymentMethod> = {
    kbzpay: 'kpay',
    wave: 'wavepay',
  };
  const normalized = value.trim().toLowerCase();
  if (MANUAL_PAYMENT_METHODS.includes(normalized as ManualPaymentMethod)) {
    return normalized as ManualPaymentMethod;
  }
  return aliases[normalized] ?? null;
}

export function normalizeTransactionReference(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const reference = value.trim();
  if (reference.length < 3 || reference.length > 120 || !/^[A-Za-z0-9][A-Za-z0-9 ._/-]*$/.test(reference)) {
    return null;
  }
  return reference;
}

export function normalizeAmount(value: unknown): string | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const amount = String(value).trim();
  if (!/^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/.test(amount)) return null;
  const [whole, fraction = ''] = amount.split('.');
  return `${whole}.${fraction.padEnd(2, '0')}`;
}

export function normalizeTransferTime(value: unknown, now = Date.now()): string | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return null;
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp) || timestamp > now + 5 * 60 * 1000) return null;
  return new Date(timestamp).toISOString();
}

export function validatePaymentProof(contentType: string, bytes: Uint8Array): string | null {
  if (bytes.length === 0 || bytes.length > MAX_PAYMENT_PROOF_BYTES) return null;

  const isPng = bytes.length >= 8
    && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
    && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;
  const isJpeg = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const isPdf = bytes.length >= 5
    && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d;

  if (contentType === 'image/png' && isPng) return 'image/png';
  if (contentType === 'image/jpeg' && isJpeg) return 'image/jpeg';
  if (contentType === 'application/pdf' && isPdf) return 'application/pdf';
  return null;
}

export function safeFileName(value: unknown): string {
  if (typeof value !== 'string') return 'payment-proof';
  const name = value.split(/[\\/]/).pop()?.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 120);
  return name || 'payment-proof';
}

export function csvCell(value: unknown): string {
  let text = value == null ? '' : String(value);
  if (/^[\t\r ]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}
