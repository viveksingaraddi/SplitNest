import React, { useState } from 'react';
import { Check, Copy, Download, ExternalLink, Smartphone, X } from 'lucide-react';
import { formatInr } from '../utils/format';
import { buildUpiPayLink, isValidUpiId, type UpiAppId } from '../utils/upi';

interface UpiPayModalProps {
  payeeName: string;
  upiId?: string | null;
  qrCodeDataUrl?: string | null;
  amount?: number;
  note?: string;
  primaryActionLabel?: string;
  onPrimaryAction?: () => void;
  onClose: () => void;
}

const UPI_APP_SHORTCUTS: Array<{ id: Exclude<UpiAppId, 'any'>; label: string }> = [
  { id: 'gpay', label: 'Google Pay' },
  { id: 'phonepe', label: 'PhonePe' },
  { id: 'paytm', label: 'Paytm' },
  { id: 'bhim', label: 'BHIM' },
];

export const UpiPayModal: React.FC<UpiPayModalProps> = ({
  payeeName,
  upiId,
  qrCodeDataUrl,
  amount,
  note,
  primaryActionLabel,
  onPrimaryAction,
  onClose,
}) => {
  const [copied, setCopied] = useState(false);

  const hasValidUpi = isValidUpiId(upiId);
  const anyUpiUrl = hasValidUpi
    ? buildUpiPayLink('any', { upiId, payeeName, amount, note })
    : null;

  const handleCopyUpi = () => {
    if (!upiId) return;
    navigator.clipboard?.writeText(upiId.trim());
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadQr = () => {
    if (!qrCodeDataUrl) return;
    const link = document.createElement('a');
    link.href = qrCodeDataUrl;
    link.download = `${payeeName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-upi-qr.png`;
    link.click();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-white border border-slate-200 rounded-xl p-6 max-w-sm w-full space-y-4 my-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900">Pay {payeeName}</h3>
            {note && <div className="text-xs text-slate-500 mt-0.5">{note}</div>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close payment window"
            className="p-1 text-slate-400 hover:text-slate-700 rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {typeof amount === 'number' && amount > 0 && (
          <div className="text-center py-2 px-3 bg-slate-50 border border-slate-200 rounded-lg">
            <div className="text-[11px] font-medium text-slate-500">Amount Due</div>
            <div className="text-2xl font-bold font-mono tabular-nums text-red-700">
              {formatInr(amount)}
            </div>
          </div>
        )}

        {qrCodeDataUrl && (
          <div className="flex flex-col items-center gap-2">
            <img
              src={qrCodeDataUrl}
              alt={`${payeeName} Payment QR`}
              className="w-48 h-48 object-contain rounded-lg border border-slate-200 bg-white p-2"
            />
            <button
              type="button"
              onClick={handleDownloadQr}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Save QR to scan from gallery</span>
            </button>
          </div>
        )}

        {hasValidUpi && upiId && (
          <div className="flex items-center justify-between gap-2 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg">
            <div className="min-w-0">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">UPI ID</div>
              <div className="text-xs font-mono text-slate-900 truncate">{upiId}</div>
            </div>
            <button
              type="button"
              onClick={handleCopyUpi}
              className="px-2.5 py-1 text-xs font-semibold bg-white border border-slate-300 rounded-md text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1 shrink-0"
            >
              {copied ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
        )}

        {anyUpiUrl ? (
          <div className="space-y-2.5 pt-1">
            <a
              href={anyUpiUrl}
              className="w-full py-2.5 px-4 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg flex items-center justify-center gap-2 transition-colors"
            >
              <Smartphone className="w-4 h-4 shrink-0" />
              <span>Open Any UPI App to Pay</span>
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
            </a>

            <div className="grid grid-cols-4 gap-1.5">
              {UPI_APP_SHORTCUTS.map((app) => {
                const url = buildUpiPayLink(app.id, { upiId, payeeName, amount, note });
                if (!url) return null;
                return (
                  <a
                    key={app.id}
                    href={url}
                    className="py-1.5 px-1 text-[11px] font-semibold text-center text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md truncate"
                  >
                    {app.label}
                  </a>
                );
              })}
            </div>
            <p className="text-[11px] text-slate-400 text-center">
              Works directly on mobile devices with any installed UPI app.
            </p>
          </div>
        ) : (
          <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
            {qrCodeDataUrl
              ? `${payeeName} has not saved a UPI ID yet. Save or scan the QR image above in your UPI app, then mark as paid.`
              : `${payeeName} has not uploaded a UPI ID or Payment QR yet.`}
          </div>
        )}

        <div className="flex gap-2 pt-2 border-t border-slate-200">
          {onPrimaryAction && primaryActionLabel && (
            <button
              type="button"
              onClick={onPrimaryAction}
              className="flex-1 py-2 px-3 text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded-lg"
            >
              {primaryActionLabel}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="py-2 px-4 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
