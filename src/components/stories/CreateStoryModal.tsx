import { useState, useRef, useEffect } from 'react';
import { collection, addDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuthStore } from '../../store/useAuthStore';
import { X, Image as ImageIcon, Send, Loader2 } from 'lucide-react';
import { toast } from 'react-hot-toast';

interface CreateStoryModalProps {
  onClose: () => void;
}

export default function CreateStoryModal({ onClose }: CreateStoryModalProps) {
  const { user, userProfile } = useAuthStore();
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [caption, setCaption] = useState('');
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !uploading) onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose, uploading]);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      toast.error('Please select an image file');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const MAX_DIM = 1080;
        let { width, height } = img;

        if (width > height) {
          if (width > MAX_DIM) {
            height = Math.round((height * MAX_DIM) / width);
            width = MAX_DIM;
          }
        } else {
          if (height > MAX_DIM) {
            width = Math.round((width * MAX_DIM) / height);
            height = MAX_DIM;
          }
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          const compressed = canvas.toDataURL('image/jpeg', 0.82);
          setSelectedImage(compressed);
        }
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleShareStory = async () => {
    if (!user || !selectedImage || uploading) return;

    setUploading(true);
    const toastId = toast.loading('Sharing your story...');

    try {
      const now = Date.now();
      const expiresAt = now + 24 * 60 * 60 * 1000;

      await addDoc(collection(db, 'stories'), {
        userId: user.uid,
        userName: userProfile?.name || user.displayName || 'User',
        userUsername: userProfile?.username || (user as any).username || 'user',
        userPhotoURL: userProfile?.photoURL || user.photoURL || '',
        mediaUrl: selectedImage,
        caption: caption.trim(),
        createdAt: new Date().toISOString(),
        expiresAt,
        viewers: [],
      });

      toast.success('Story shared!', { id: toastId });
      onClose();
    } catch (err: any) {
      console.error('Failed to share story:', err);
      toast.error('Failed to share story: ' + err.message, { id: toastId });
    } finally {
      setUploading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-story-title"
      onClick={() => {
        if (!uploading) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="aurora-panel w-full max-w-md rounded-3xl overflow-hidden flex flex-col relative animate-aurora-in"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
          <div>
            <h3 id="create-story-title" className="font-display font-bold text-base text-text">
              Create Story
            </h3>
            <p className="text-xs text-text-secondary">Visible to your followers for 24 hours</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={uploading}
            aria-label="Close create story dialog"
            className="min-h-[36px] min-w-[36px] rounded-xl hover:bg-white/[0.08] text-text-secondary hover:text-text flex items-center justify-center transition-colors"
          >
            <X size={19} />
          </button>
        </div>

        {/* Story Content Area */}
        <div className="p-5 flex flex-col items-center">
          {selectedImage ? (
            <div className="relative w-full aspect-[9/16] max-h-[420px] rounded-2xl overflow-hidden bg-background flex items-center justify-center border border-white/[0.1]">
              <img
                src={selectedImage}
                alt="Story preview"
                className="w-full h-full object-contain"
              />
              {caption.trim() && (
                <div className="absolute bottom-4 left-4 right-4 bg-black/65 backdrop-blur-md text-white text-sm px-4 py-2.5 rounded-xl text-center border border-white/10">
                  {caption}
                </div>
              )}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
                className="absolute top-3 right-3 bg-black/65 hover:bg-black/85 backdrop-blur-md text-white text-xs font-display font-semibold px-3 py-1.5 rounded-xl border border-white/15 transition-colors"
              >
                Change Photo
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full aspect-[9/16] max-h-[360px] rounded-2xl border border-dashed border-white/20 hover:border-primary/70 flex flex-col items-center justify-center gap-3 bg-surface/50 hover:bg-surface/80 transition-all"
            >
              <div className="w-14 h-14 rounded-2xl bg-primary/15 border border-primary/25 flex items-center justify-center text-accent">
                <ImageIcon size={28} />
              </div>
              <div className="text-center px-4">
                <p className="font-display font-semibold text-text text-sm">
                  Choose a photo for your story
                </p>
                <p className="text-xs text-text-secondary mt-1">
                  Automatically expires after 24 hours
                </p>
              </div>
            </button>
          )}

          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileSelect}
            accept="image/*"
            className="hidden"
          />

          {selectedImage && (
            <div className="w-full mt-4 space-y-1.5">
              <input
                type="text"
                value={caption}
                onChange={(e) => setCaption(e.target.value.slice(0, 120))}
                placeholder="Add a caption... (optional)"
                aria-label="Story caption"
                maxLength={120}
                className="aurora-input w-full rounded-xl px-4 py-2.5 text-sm"
              />
              <div className="flex justify-between items-center text-[11px] text-text-secondary px-1">
                <span>Disappears in 24h</span>
                <span className="font-mono tabular-nums">{caption.length}/120</span>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-4 border-t border-white/[0.08] flex gap-2.5 justify-end bg-background/40">
          <button
            type="button"
            onClick={onClose}
            disabled={uploading}
            className="min-h-[42px] px-4 py-2 text-xs font-display font-semibold rounded-xl hover:bg-white/[0.07] text-text-secondary hover:text-text transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleShareStory}
            disabled={!selectedImage || uploading}
            className="aurora-btn-primary min-h-[42px] px-5 py-2 text-xs rounded-xl inline-flex items-center gap-2"
          >
            {uploading ? (
              <>
                <Loader2 size={15} className="animate-spin" />
                <span>Sharing...</span>
              </>
            ) : (
              <>
                <Send size={14} />
                <span>Share Story</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
