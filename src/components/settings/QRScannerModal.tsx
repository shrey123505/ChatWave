import { useEffect, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { X, Camera, QrCode } from 'lucide-react';

export default function QRScannerModal({
  onClose,
  onScan
}: {
  onClose: () => void;
  onScan: (uid: string) => void;
}) {
  const [error, setError] = useState('');
  const [manualUid, setManualUid] = useState('');

  useEffect(() => {
    const html5QrCode = new Html5Qrcode('reader');
    let isMounted = true;

    const extractUid = (text: string) => {
      try {
        if (text.includes('user=')) {
          const match = text.match(/[?&]user=([^&#]+)/);
          if (match && match[1]) return match[1];
        }
        return text.trim();
      } catch {
        return text.trim();
      }
    };

    html5QrCode
      .start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        (decodedText) => {
          const uid = extractUid(decodedText);
          if (uid && isMounted) {
            html5QrCode
              .stop()
              .catch(() => {})
              .finally(() => {
                onScan(uid);
                onClose();
              });
          }
        },
        (_) => {}
      )
      .catch((err) => {
        console.warn('Camera start warning:', err);
        if (isMounted) {
          setError('Camera permission denied or camera unavailable.');
        }
      });

    return () => {
      isMounted = false;
      if (html5QrCode.isScanning) {
        html5QrCode.stop().catch(() => {});
      }
    };
  }, [onClose, onScan]);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualUid.trim()) return;
    onScan(manualUid.trim());
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Scan QR Code"
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-[#050814]/85 backdrop-blur-lg"
    >
      <div className="aurora-panel w-full max-w-md rounded-3xl overflow-hidden flex flex-col relative text-text animate-aurora-scale-in">
        <div className="px-5 py-4 border-b border-white/[0.08] flex justify-between items-center bg-background-secondary/70">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-primary/15 border border-primary/25 text-primary flex items-center justify-center">
              <QrCode size={16} />
            </div>
            <h2 className="font-display text-base font-bold text-text">Scan Connect QR</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close QR scanner"
            className="w-9 h-9 rounded-xl hover:bg-white/[0.08] text-text-secondary hover:text-text flex items-center justify-center transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-6 flex flex-col items-center">
          {error ? (
            <div className="w-full text-center p-5 rounded-2xl bg-surface/60 border border-white/[0.08] space-y-2">
              <Camera size={24} className="mx-auto text-red-400" />
              <p className="text-red-300 text-xs font-medium">{error}</p>
              <p className="text-xs text-text-secondary">
                You can manually paste a ChatWave User ID below.
              </p>
            </div>
          ) : (
            <div
              id="reader"
              className="w-full max-w-xs rounded-2xl overflow-hidden border-2 border-primary/60 shadow-aurora-sm bg-background"
            />
          )}

          <p className="mt-4 text-text-secondary text-xs text-center max-w-xs leading-relaxed">
            Point your camera at a friend's ChatWave QR code from Settings to open their profile
            instantly.
          </p>

          <form onSubmit={handleManualSubmit} className="mt-5 w-full flex gap-2">
            <input
              type="text"
              aria-label="Manual User ID"
              placeholder="Or paste User ID here..."
              value={manualUid}
              onChange={(e) => setManualUid(e.target.value)}
              className="aurora-input flex-1 px-3.5 py-2.5 text-xs"
            />
            <button
              type="submit"
              disabled={!manualUid.trim()}
              className="aurora-btn-primary px-4 py-2.5 rounded-xl text-xs font-semibold disabled:opacity-40 shrink-0"
            >
              Open
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
