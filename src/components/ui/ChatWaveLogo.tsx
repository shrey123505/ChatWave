import { useId } from 'react';

interface ChatWaveLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  className?: string;
}

export default function ChatWaveLogo({
  size = 'md',
  showWordmark = true,
  className = '',
}: ChatWaveLogoProps) {
  const uid = useId().replace(/:/g, '');
  const dims =
    size === 'sm' ? 'w-7 h-7' : size === 'lg' ? 'w-11 h-11' : 'w-8 h-8';
  const textClass =
    size === 'sm'
      ? 'text-lg'
      : size === 'lg'
        ? 'text-3xl sm:text-4xl'
        : 'text-xl';

  return (
    <div className={`inline-flex items-center gap-2.5 select-none shrink-0 ${className}`}>
      <svg
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`${dims} shrink-0 drop-shadow-[0_4px_14px_rgba(121,87,255,0.4)]`}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`cw-top-${uid}`} x1="4" y1="10" x2="44" y2="26" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="var(--color-accent)" />
            <stop offset="50%" stopColor="var(--color-secondary)" />
            <stop offset="100%" stopColor="var(--color-primary)" />
          </linearGradient>
          <linearGradient id={`cw-bot-${uid}`} x1="6" y1="26" x2="42" y2="40" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="var(--color-secondary)" />
            <stop offset="60%" stopColor="var(--color-primary)" />
            <stop offset="100%" stopColor="#A78BFA" />
          </linearGradient>
        </defs>
        <path
          d="M5 26.2C9.2 14.8 20.4 10.6 29.2 16.5C35.2 20.6 40.6 20 44.5 16C41.2 26.4 30.8 30 22.6 24.4C16.5 20.2 10 21.5 5 26.2Z"
          fill={`url(#cw-top-${uid})`}
        />
        <path
          d="M8 36.8C12.2 27.6 22 25.2 29.6 30.4C34.8 33.8 39.6 33.5 43.8 29.8C40.8 38.6 31.6 42.4 23.8 37.2C18.2 33.4 12.8 33.8 8 36.8Z"
          fill={`url(#cw-bot-${uid})`}
        />
      </svg>

      {showWordmark && (
        <span
          className={`font-display font-extrabold tracking-tight leading-none whitespace-nowrap ${textClass}`}
        >
          <span className="text-text">Chat</span>
          <span className="bg-clip-text text-transparent bg-gradient-to-r from-primary via-secondary to-accent">
            Wave
          </span>
        </span>
      )}
    </div>
  );
}
