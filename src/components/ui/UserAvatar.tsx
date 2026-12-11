import { useState } from 'react';

interface UserAvatarProps {
  src?: string | null;
  name?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  isOnline?: boolean;
  showOfflineDot?: boolean;
  ring?: 'none' | 'aurora' | 'primary' | 'subtle';
  className?: string;
}

const SIZE_MAP = {
  xs: 'w-7 h-7 text-xs',
  sm: 'w-9 h-9 text-xs',
  md: 'w-11 h-11 text-sm',
  lg: 'w-14 h-14 text-lg',
  xl: 'w-24 h-24 sm:w-28 sm:h-28 text-3xl',
};

const DOT_MAP = {
  xs: 'w-2 h-2 border',
  sm: 'w-2.5 h-2.5 border-2',
  md: 'w-3 h-3 border-2',
  lg: 'w-3.5 h-3.5 border-2',
  xl: 'w-4 h-4 border-2',
};

export default function UserAvatar({
  src,
  name,
  size = 'md',
  isOnline,
  showOfflineDot = false,
  ring = 'subtle',
  className = '',
}: UserAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const initial = (name || 'U').trim().charAt(0).toUpperCase() || 'U';
  const showImage = Boolean(src) && !imgFailed;

  const ringClass =
    ring === 'aurora'
      ? 'p-[2px] aurora-story-ring'
      : ring === 'primary'
        ? 'ring-2 ring-primary/60'
        : ring === 'subtle'
          ? 'border border-white/[0.12]'
          : '';

  return (
    <div className={`relative inline-flex shrink-0 ${className}`}>
      <div
        className={`${SIZE_MAP[size]} rounded-full overflow-hidden flex items-center justify-center bg-surface-elevated ${ringClass}`}
      >
        <div
          className={`w-full h-full rounded-full overflow-hidden flex items-center justify-center ${
            ring === 'aurora' ? 'bg-background-secondary border border-background' : ''
          }`}
        >
          {showImage ? (
            <img
              src={src!}
              alt={name || 'User avatar'}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <span className="font-display font-bold bg-gradient-to-br from-primary/30 to-secondary/20 w-full h-full flex items-center justify-center text-text">
              {initial}
            </span>
          )}
        </div>
      </div>

      {(isOnline || showOfflineDot) && (
        <span
          aria-label={isOnline ? 'Online' : 'Offline'}
          className={`absolute bottom-0 right-0 rounded-full border-background-secondary ${DOT_MAP[size]} ${
            isOnline ? 'bg-emerald-400' : 'bg-slate-500'
          }`}
        />
      )}
    </div>
  );
}
