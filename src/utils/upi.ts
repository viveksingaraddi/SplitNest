export type UpiAppId = 'any' | 'gpay' | 'phonepe' | 'paytm' | 'bhim';

const SAFE_UPI_REGEX = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z0-9.-]{2,64}$/;

export function isValidUpiId(upiId: string | null | undefined): boolean {
  if (!upiId) return false;
  return SAFE_UPI_REGEX.test(upiId.trim());
}

export function buildUpiPayLink(
  app: UpiAppId,
  params: {
    upiId: string | null | undefined;
    payeeName: string;
    amount?: number;
    note?: string;
  }
): string | null {
  const pa = (params.upiId || '').trim();
  if (!isValidUpiId(pa)) return null;

  const pn = (params.payeeName || 'Roommate').trim().slice(0, 50);
  const tn = (params.note || 'SplitNest settlement').trim().slice(0, 60);

  const qs = new URLSearchParams({
    pa,
    pn,
    cu: 'INR',
    tn,
  });

  if (typeof params.amount === 'number' && Number.isFinite(params.amount) && params.amount > 0) {
    qs.set('am', params.amount.toFixed(2));
  }

  const query = qs.toString();
  switch (app) {
    case 'gpay':
      return `tez://upi/pay?${query}`;
    case 'phonepe':
      return `phonepe://pay?${query}`;
    case 'paytm':
      return `paytmmp://pay?${query}`;
    case 'bhim':
      return `bhim://upi/pay?${query}`;
    case 'any':
    default:
      return `upi://pay?${query}`;
  }
}

export async function extractUpiIdFromQrDataUrl(dataUrl: string): Promise<string | null> {
  try {
    const BarcodeDetectorCtor = (
      window as unknown as {
        BarcodeDetector?: new (opts?: { formats: string[] }) => {
          detect: (img: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
        };
      }
    ).BarcodeDetector;
    if (!BarcodeDetectorCtor) return null;

    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('QR image load error'));
      el.src = dataUrl;
    });

    const detector = new BarcodeDetectorCtor({ formats: ['qr_code'] });
    const barcodes = await detector.detect(img);
    for (const code of barcodes) {
      const raw = code.rawValue || '';
      if (raw.toLowerCase().startsWith('upi://pay')) {
        const parsed = new URL(raw);
        const pa = parsed.searchParams.get('pa')?.trim();
        if (pa && isValidUpiId(pa)) return pa;
      }
    }
    return null;
  } catch {
    return null;
  }
}
