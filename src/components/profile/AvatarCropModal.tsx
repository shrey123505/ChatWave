import { useState, useRef, useEffect } from 'react';
import { X, Check, ZoomIn, ZoomOut, RotateCcw } from 'lucide-react';

export default function AvatarCropModal({
  imageSrc,
  onClose,
  onSave
}: {
  imageSrc: string;
  onClose: () => void;
  onSave: (croppedBase64: string) => Promise<void>;
}) {
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [isSaving, setIsSaving] = useState(false);
  const [baseDimensions, setBaseDimensions] = useState<{ width: number; height: number } | null>(
    null
  );

  const imgRef = useRef<HTMLImageElement | null>(null);
  const isDraggingRef = useRef(false);
  const dragStartRef = useRef({ x: 0, y: 0 });
  const startOffsetRef = useRef({ x: 0, y: 0 });

  const CROP_SIZE = 260;

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isSaving, onClose]);

  const handleImageLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const { naturalWidth, naturalHeight } = e.currentTarget;
    if (!naturalWidth || !naturalHeight) return;

    let initWidth = CROP_SIZE;
    let initHeight = CROP_SIZE;

    if (naturalWidth < naturalHeight) {
      initWidth = CROP_SIZE;
      initHeight = CROP_SIZE * (naturalHeight / naturalWidth);
    } else {
      initHeight = CROP_SIZE;
      initWidth = CROP_SIZE * (naturalWidth / naturalHeight);
    }

    setBaseDimensions({ width: initWidth, height: initHeight });
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    isDraggingRef.current = true;
    dragStartRef.current = { x: e.clientX, y: e.clientY };
    startOffsetRef.current = { ...offset };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isDraggingRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setOffset({
      x: startOffsetRef.current.x + dx,
      y: startOffsetRef.current.y + dy
    });
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    isDraggingRef.current = false;
    try {
      (e.target as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {}
  };

  const handleReset = () => {
    setZoom(1);
    setOffset({ x: 0, y: 0 });
  };

  const handleApplyCrop = async () => {
    const img = imgRef.current;
    if (!img || !baseDimensions) return;

    setIsSaving(true);

    try {
      const OUTPUT_SIZE = 300;
      const canvas = document.createElement('canvas');
      canvas.width = OUTPUT_SIZE;
      canvas.height = OUTPUT_SIZE;
      const ctx = canvas.getContext('2d');

      if (!ctx) return;

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      ctx.beginPath();
      ctx.arc(OUTPUT_SIZE / 2, OUTPUT_SIZE / 2, OUTPUT_SIZE / 2, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();

      const ratio = OUTPUT_SIZE / CROP_SIZE;
      const canvasW = baseDimensions.width * zoom * ratio;
      const canvasH = baseDimensions.height * zoom * ratio;

      const centerX = OUTPUT_SIZE / 2 + offset.x * ratio;
      const centerY = OUTPUT_SIZE / 2 + offset.y * ratio;

      const drawX = centerX - canvasW / 2;
      const drawY = centerY - canvasH / 2;

      ctx.drawImage(img, drawX, drawY, canvasW, canvasH);

      const croppedBase64 = canvas.toDataURL('image/jpeg', 0.8);
      await onSave(croppedBase64);
      onClose();
    } catch (err) {
      console.error('Crop save error:', err);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Adjust profile photo"
      onClick={(e) => {
        e.stopPropagation();
        if (!isSaving) onClose();
      }}
      className="fixed inset-0 z-[80] bg-[#050814]/90 backdrop-blur-xl flex items-center justify-center p-4 select-none"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="aurora-panel w-full max-w-sm rounded-3xl overflow-hidden flex flex-col items-center animate-aurora-scale-in"
      >
        {/* Header */}
        <div className="w-full px-5 py-4 border-b border-white/[0.08] flex justify-between items-center bg-background-secondary/70">
          <h3 className="font-display font-bold text-base text-text">Adjust Profile Photo</h3>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Close photo cropper"
            className="w-9 h-9 rounded-xl hover:bg-white/[0.08] text-text-secondary hover:text-text flex items-center justify-center transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Circular Crop Viewport */}
        <div className="relative w-full h-80 flex items-center justify-center bg-background overflow-hidden cursor-move touch-none">
          <img
            ref={imgRef}
            src={imageSrc}
            alt="Crop Preview"
            onLoad={handleImageLoad}
            draggable={false}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            style={{
              width: baseDimensions ? `${baseDimensions.width}px` : 'auto',
              height: baseDimensions ? `${baseDimensions.height}px` : 'auto',
              transform: `translate(${offset.x}px, ${offset.y}px) scale(${zoom})`,
              transformOrigin: 'center center',
              transition: isDraggingRef.current ? 'none' : 'transform 0.08s ease-out',
              maxWidth: 'none',
              maxHeight: 'none'
            }}
            className="pointer-events-auto select-none opacity-95 hover:opacity-100"
          />

          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              background: `radial-gradient(circle ${CROP_SIZE / 2}px at center, transparent ${
                CROP_SIZE / 2 - 2
              }px, rgba(7, 11, 24, 0.8) ${CROP_SIZE / 2}px)`
            }}
          />

          <div
            className="absolute pointer-events-none rounded-full border-2 border-accent/90 shadow-aurora ring-4 ring-background/60 flex items-center justify-center"
            style={{ width: `${CROP_SIZE}px`, height: `${CROP_SIZE}px` }}
          >
            <div className="w-2 h-2 rounded-full bg-accent/35" />
          </div>
        </div>

        {/* Controls & Zoom Slider */}
        <div className="w-full p-4 sm:p-5 space-y-3.5 bg-background-secondary/80 border-t border-white/[0.08]">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setZoom((prev) => Math.max(1, +(prev - 0.2).toFixed(2)))}
              aria-label="Zoom out"
              className="text-text-secondary hover:text-text p-1.5 rounded-lg hover:bg-white/[0.06] transition-colors"
              title="Zoom out"
            >
              <ZoomOut size={17} />
            </button>
            <input
              type="range"
              aria-label="Zoom level"
              min="1"
              max="3"
              step="0.05"
              value={zoom}
              onChange={(e) => setZoom(parseFloat(e.target.value))}
              className="flex-1 h-1.5 bg-white/15 rounded-lg appearance-none cursor-pointer accent-primary"
            />
            <button
              type="button"
              onClick={() => setZoom((prev) => Math.min(3, +(prev + 0.2).toFixed(2)))}
              aria-label="Zoom in"
              className="text-text-secondary hover:text-text p-1.5 rounded-lg hover:bg-white/[0.06] transition-colors"
              title="Zoom in"
            >
              <ZoomIn size={17} />
            </button>
            <button
              type="button"
              onClick={handleReset}
              aria-label="Reset zoom and position"
              className="p-2 rounded-xl bg-white/[0.07] hover:bg-white/[0.14] text-text-secondary hover:text-text transition-colors"
              title="Reset Position"
            >
              <RotateCcw size={15} />
            </button>
          </div>

          <p className="text-[11px] text-center text-text-secondary">
            Drag photo to frame · Use slider to zoom
          </p>

          <div className="flex gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="flex-1 min-h-[42px] py-2.5 px-4 bg-white/[0.07] hover:bg-white/[0.12] rounded-xl text-sm font-semibold text-text-secondary hover:text-text transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleApplyCrop}
              disabled={isSaving || !baseDimensions}
              className="aurora-btn-primary flex-1 min-h-[42px] py-2.5 px-4 font-semibold rounded-xl text-sm flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {isSaving ? (
                <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <Check size={17} />
                  Save Photo
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
