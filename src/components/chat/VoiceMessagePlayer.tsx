import { useState, useRef, useEffect } from 'react';
import { Play, Pause, Mic } from 'lucide-react';

const WAVEFORM_BARS = [32, 60, 44, 86, 54, 92, 68, 40, 78, 96, 62, 48, 84, 52, 70, 42, 64, 38];

export default function VoiceMessagePlayer({
  audioUrl,
  isMe,
}: {
  audioUrl: string;
  isMe: boolean;
}) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const onLoadedMetadata = () => {
      setDuration(Number.isFinite(audio.duration) ? audio.duration : 0);
    };

    const onTimeUpdate = () => {
      setCurrentTime(audio.currentTime || 0);
    };

    const onEnded = () => {
      setIsPlaying(false);
      setCurrentTime(0);
    };

    audio.addEventListener('loadedmetadata', onLoadedMetadata);
    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('ended', onEnded);

    return () => {
      audio.removeEventListener('loadedmetadata', onLoadedMetadata);
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('ended', onEnded);
    };
  }, []);

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;

    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      audio
        .play()
        .then(() => {
          setIsPlaying(true);
        })
        .catch((err) => {
          console.error('Audio playback error:', err);
        });
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const audio = audioRef.current;
    if (!audio) return;
    const time = Number(e.target.value);
    audio.currentTime = time;
    setCurrentTime(time);
  };

  const formatTime = (secs: number) => {
    if (isNaN(secs) || !Number.isFinite(secs) || secs < 0) return '0:00';
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const progressRatio = duration > 0 ? Math.min(1, currentTime / duration) : 0;

  return (
    <div className="flex items-center gap-3 py-1 min-w-[210px] sm:min-w-[248px]">
      <audio ref={audioRef} src={audioUrl} preload="metadata" />

      <button
        type="button"
        onClick={togglePlay}
        aria-label={isPlaying ? 'Pause voice message' : 'Play voice message'}
        className={`w-10 h-10 rounded-full flex items-center justify-center transition-transform active:scale-95 shadow-md shrink-0 ${
          isMe
            ? 'bg-white text-primary hover:bg-white/95'
            : 'aurora-gradient-bg text-white hover:brightness-110'
        }`}
      >
        {isPlaying ? (
          <Pause size={15} className="fill-current" />
        ) : (
          <Play size={15} className="fill-current ml-0.5" />
        )}
      </button>

      <div className="flex-1 flex flex-col justify-center gap-1.5 min-w-0">
        {/* Visual Waveform + Interactive Scrubber */}
        <div className="relative h-6 flex items-center">
          <div
            aria-hidden="true"
            className="w-full h-full flex items-center justify-between gap-[3px] pointer-events-none"
          >
            {WAVEFORM_BARS.map((heightPct, idx) => {
              const barProgress = (idx + 1) / WAVEFORM_BARS.length;
              const isFilled = barProgress <= progressRatio;
              return (
                <span
                  key={idx}
                  style={{ height: `${heightPct}%` }}
                  className={`flex-1 rounded-full transition-colors duration-150 ${
                    isFilled
                      ? isMe
                        ? 'bg-white'
                        : 'bg-accent'
                      : isMe
                        ? 'bg-white/35'
                        : 'bg-white/20'
                  }`}
                />
              );
            })}
          </div>
          <input
            type="range"
            min="0"
            max={duration || 100}
            step="0.1"
            value={currentTime}
            onChange={handleSeek}
            aria-label="Seek voice message"
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
          />
        </div>

        <div
          className={`flex justify-between items-center text-[10px] font-mono tabular-nums ${
            isMe ? 'text-white/80' : 'text-text-secondary'
          }`}
        >
          <span>{formatTime(currentTime)}</span>
          <span className="inline-flex items-center gap-1">
            <Mic size={10} />
            <span>{formatTime(duration)}</span>
          </span>
        </div>
      </div>
    </div>
  );
}
