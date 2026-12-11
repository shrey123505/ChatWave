import { useState, useEffect } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { X, Check, Trash2, AlertTriangle, Crown, Palette, Copy, Share2, Sparkles } from 'lucide-react';
import { useAuthStore } from '../../store/useAuthStore';
import { isAdmin } from '../../utils/admin';
import { THEME_PRESETS } from '../../utils/chatHelpers';
import DeleteAccountModal from './DeleteAccountModal';
import toast from 'react-hot-toast';

export default function SettingsModal({
  onClose,
  onOpenAdmin
}: {
  onClose: () => void;
  onOpenAdmin?: () => void;
}) {
  const { theme, setTheme, user, userProfile } = useAuthStore();
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const profileUrl = window.location.origin + '?user=' + user?.uid;
  const isUserAdmin = isAdmin(userProfile, user);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !showDeleteModal) onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose, showDeleteModal]);

  const handleCopyInviteLink = () => {
    navigator.clipboard.writeText(profileUrl);
    toast.success('Profile invite link copied!');
  };

  const handleShareProfile = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: `Chat with ${userProfile?.name || 'me'} on ChatWave`,
          text: 'Connect with me on ChatWave!',
          url: profileUrl
        });
      } catch {}
    } else {
      handleCopyInviteLink();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Appearance and Settings"
      onClick={() => {
        if (!showDeleteModal) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[#050814]/80 backdrop-blur-lg"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="aurora-panel w-full max-w-xl rounded-3xl overflow-hidden flex flex-col max-h-[90vh] animate-aurora-scale-in"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/[0.08] flex justify-between items-center bg-background-secondary/70 text-text">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-primary/15 text-primary border border-primary/25 flex items-center justify-center">
              <Palette size={18} />
            </div>
            <div>
              <h2 className="font-display text-base sm:text-lg font-bold leading-tight text-text">
                Appearance & Settings
              </h2>
              <p className="text-xs text-text-secondary">
                Theme studio, instant connect QR & account controls
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="w-9 h-9 rounded-xl hover:bg-white/[0.08] flex items-center justify-center transition-colors text-text-secondary hover:text-text"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-5 sm:p-6 overflow-y-auto space-y-6 flex-1 text-text">
          {/* Admin Command Center Quick Access */}
          {isUserAdmin && (
            <div className="p-4 rounded-2xl border border-amber-500/30 bg-amber-500/[0.06] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-amber-300 font-display font-bold text-sm">
                  <Crown size={17} />
                  <span>Platform Administration</span>
                </div>
                <span className="text-[11px] font-mono uppercase tracking-wider text-amber-300/90 font-semibold">
                  Owner
                </span>
              </div>
              <p className="text-xs text-text-secondary leading-relaxed">
                Manage platform users, review community safety reports, and dispatch broadcasts.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAdmin?.();
                }}
                className="w-full min-h-[42px] py-2.5 px-4 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-[#070B18] font-bold rounded-xl text-xs transition-all flex items-center justify-center gap-2 active:scale-95"
              >
                <Crown size={15} /> Open Admin Command Center
              </button>
            </div>
          )}

          {/* Theme Studio */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-display font-bold uppercase tracking-wider text-text-secondary flex items-center gap-1.5">
                <Sparkles size={13} className="text-accent" /> Theme Studio · 6 Presets
              </h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {THEME_PRESETS.map((t) => {
                const isSelected = theme === t.id;
                return (
                  <button
                    type="button"
                    key={t.id}
                    onClick={() => {
                      setTheme(t.id);
                      toast.success(`Applied ${t.name} theme`, { id: 'theme-toast', duration: 1500 });
                    }}
                    className={`flex items-center gap-3 p-3 rounded-2xl border text-left transition-all active:scale-95 ${
                      isSelected
                        ? 'border-primary/70 bg-primary/15 shadow-aurora-sm'
                        : 'border-white/[0.08] hover:border-white/20 bg-surface/60 hover:bg-surface-elevated'
                    }`}
                  >
                    <div
                      className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border border-white/15 relative overflow-hidden"
                      style={{ backgroundColor: t.bg }}
                    >
                      <div
                        className={`w-6 h-6 rounded-full bg-gradient-to-tr ${t.preview} flex items-center justify-center shadow`}
                      >
                        {isSelected && <Check size={13} className="text-white stroke-[3]" />}
                      </div>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-display font-bold text-text leading-snug">{t.name}</p>
                      <p className="text-[11px] text-text-secondary leading-snug mt-0.5">{t.subtitle}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <hr className="border-white/[0.08]" />

          {/* QR Code & Direct Invite Section */}
          <div className="flex flex-col items-center text-center space-y-3.5 bg-surface/60 border border-white/[0.08] rounded-2xl p-5">
            <h3 className="font-display text-sm font-bold text-text">Instant Connect QR Code</h3>
            <div className="p-3.5 bg-white rounded-2xl shadow-panel border-2 border-primary/40">
              <QRCodeSVG value={profileUrl} size={156} fgColor="#070B18" bgColor="#ffffff" />
            </div>
            <p className="text-xs text-text-secondary max-w-xs leading-relaxed">
              Scan this QR code or share your invite link to connect with{' '}
              <span className="text-accent font-semibold">@{userProfile?.username || 'you'}</span>.
            </p>
            <div className="flex items-center gap-2.5 w-full max-w-xs pt-1">
              <button
                type="button"
                onClick={handleCopyInviteLink}
                className="flex-1 min-h-[40px] py-2 px-3 rounded-xl bg-white/[0.07] hover:bg-white/[0.13] border border-white/[0.09] text-xs font-semibold flex items-center justify-center gap-1.5 transition-all active:scale-95 text-text"
              >
                <Copy size={14} className="text-accent" /> Copy Link
              </button>
              <button
                type="button"
                onClick={handleShareProfile}
                className="aurora-btn-primary flex-1 min-h-[40px] py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <Share2 size={14} /> Share Profile
              </button>
            </div>
          </div>

          <hr className="border-white/[0.08]" />

          {/* Danger Zone: Account Deletion */}
          <div className="p-4 rounded-2xl border border-red-500/25 bg-red-500/[0.06] space-y-3">
            <div className="flex items-center gap-2 text-red-400 font-display font-semibold text-sm">
              <AlertTriangle size={16} />
              <span>Danger Zone</span>
            </div>
            <p className="text-xs text-text-secondary leading-relaxed">
              Permanently delete your account, profile data, and active 24-hour stories.
            </p>
            <button
              type="button"
              onClick={() => setShowDeleteModal(true)}
              className="w-full min-h-[42px] py-2.5 px-4 bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/30 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 active:scale-95"
            >
              <Trash2 size={14} /> Delete Account
            </button>
          </div>
        </div>
      </div>

      {showDeleteModal && (
        <DeleteAccountModal
          onClose={() => {
            setShowDeleteModal(false);
            onClose();
          }}
        />
      )}
    </div>
  );
}
