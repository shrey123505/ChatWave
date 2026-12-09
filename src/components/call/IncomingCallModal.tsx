import { useEffect } from 'react';
import { Phone, PhoneOff, Video } from 'lucide-react';
import { startRingtone, stopRingtone } from '../../utils/notification';
import UserAvatar from '../ui/UserAvatar';

export default function IncomingCallModal({
  call,
  onAccept,
  onDecline
}: {
  call: {
    id: string;
    callerId: string;
    callerName: string;
    callerPhotoURL?: string;
    type: 'video' | 'audio';
  };
  onAccept: () => void;
  onDecline: () => void;
}) {
  useEffect(() => {
    startRingtone();
    return () => {
      stopRingtone();
    };
  }, []);

  const handleAccept = () => {
    stopRingtone();
    onAccept();
  };

  const handleDecline = () => {
    stopRingtone();
    onDecline();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Incoming ${call.type} call from ${call.callerName}`}
      className="fixed inset-0 z-50 bg-[#050814]/85 backdrop-blur-xl flex items-center justify-center p-4"
    >
      <div className="aurora-panel w-full max-w-sm rounded-3xl p-7 sm:p-8 flex flex-col items-center text-center text-text relative overflow-hidden animate-aurora-scale-in">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 inset-x-0 h-44 opacity-50"
          style={{
            background:
              'radial-gradient(60% 60% at 50% 40%, rgba(121, 87, 255, 0.35), transparent 75%)'
          }}
        />

        {/* Caller Avatar with Aurora Ring */}
        <div className="relative my-4">
          <UserAvatar
            src={call.callerPhotoURL}
            name={call.callerName}
            size="xl"
            ring="aurora"
            className="relative z-10 shadow-aurora"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 rounded-full border-2 border-accent/60 animate-ping opacity-35 pointer-events-none"
          />
        </div>

        {/* Caller Details */}
        <h3 className="font-display text-xl sm:text-2xl font-bold mt-2 tracking-tight text-text">
          {call.callerName}
        </h3>
        <p className="text-xs sm:text-sm text-text-secondary mt-1.5 flex items-center gap-1.5 font-medium">
          {call.type === 'video' ? (
            <Video size={15} className="text-accent" />
          ) : (
            <Phone size={15} className="text-accent" />
          )}
          <span>Incoming {call.type === 'video' ? 'Video' : 'Voice'} Call</span>
        </p>

        {/* Action Buttons: Decline and Accept */}
        <div className="flex items-center justify-center gap-12 mt-8 w-full">
          <div className="flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={handleDecline}
              aria-label="Decline call"
              className="w-14 h-14 rounded-full bg-red-600 hover:bg-red-500 text-white flex items-center justify-center transition-all shadow-lg shadow-red-900/40 active:scale-95"
              title="Decline"
            >
              <PhoneOff size={24} />
            </button>
            <span className="text-xs text-red-400 font-medium">Decline</span>
          </div>

          <div className="flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={handleAccept}
              aria-label="Accept call"
              className="w-14 h-14 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white flex items-center justify-center transition-all shadow-lg shadow-emerald-900/40 ring-4 ring-emerald-500/20 active:scale-95"
              title="Accept"
            >
              {call.type === 'video' ? <Video size={24} /> : <Phone size={24} />}
            </button>
            <span className="text-xs text-emerald-400 font-medium">Accept</span>
          </div>
        </div>
      </div>
    </div>
  );
}
