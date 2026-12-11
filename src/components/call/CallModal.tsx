import { useEffect, useRef, useState } from 'react';
import {
  doc,
  onSnapshot,
  updateDoc,
  collection,
  addDoc,
  serverTimestamp
} from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuthStore } from '../../store/useAuthStore';
import {
  PhoneOff,
  Mic,
  MicOff,
  Video,
  VideoOff,
  FlipHorizontal,
  RotateCw,
  Maximize2,
  Minimize2,
  RefreshCw,
  MonitorUp,
  ArrowLeftRight
} from 'lucide-react';
import toast from 'react-hot-toast';
import UserAvatar from '../ui/UserAvatar';
import { formatCallDuration } from '../../utils/chatHelpers';

const ICE_SERVERS = {
  iceServers: [
    { urls: ['stun:stun1.l.google.com:19302', 'stun:stun2.l.google.com:19302'] },
    { urls: ['stun:stun3.l.google.com:19302', 'stun:stun4.l.google.com:19302'] }
  ]
};

const WAVE_BAR_DELAYS = [0, 120, 240, 80, 200, 320, 140, 60, 260];

export default function CallModal({
  callId,
  isCaller,
  callType,
  remoteUser,
  onEndCall
}: {
  callId: string;
  isCaller: boolean;
  callType: 'video' | 'audio';
  remoteUser: { uid: string; name: string; username?: string; photoURL?: string };
  onEndCall: () => void;
}) {
  const { user, userProfile } = useAuthStore();
  const [callStatus, setCallStatus] = useState<'connecting' | 'connected' | 'ended'>('connecting');
  const [isAudioMuted, setIsAudioMuted] = useState(false);
  const [isVideoDisabled, setIsVideoDisabled] = useState(callType === 'audio');
  const [callDuration, setCallDuration] = useState(0);

  // Video Orientation, Mirroring & Camera Controls (Fixes opposite/inverted/sideways video issues)
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [isLocalMirrored, setIsLocalMirrored] = useState(true);
  const [isRemoteMirrored, setIsRemoteMirrored] = useState(false);
  const [remoteRotation, setRemoteRotation] = useState<0 | 90 | 180 | 270>(0);
  const [isObjectContain, setIsObjectContain] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [isSwappedView, setIsSwappedView] = useState(false);

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const peerConnectionRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const ringTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isEndingRef = useRef<boolean>(false);
  const callStatusRef = useRef<'connecting' | 'connected' | 'ended'>('connecting');
  callStatusRef.current = callStatus;

  const endCall = async (notifyPeer = true) => {
    if (isEndingRef.current) return;
    isEndingRef.current = true;

    toast('Call ended', { id: 'call-status-toast', duration: 1500 });
    if (timerRef.current) clearInterval(timerRef.current);
    if (ringTimeoutRef.current) clearTimeout(ringTimeoutRef.current);

    if (notifyPeer) {
      try {
        await updateDoc(doc(db, 'calls', callId), {
          status: 'ended',
          endedAt: serverTimestamp()
        });

        // If caller hangs up while still ringing/connecting, log a missed_call alert in receiver's inbox
        if (isCaller && callStatusRef.current === 'connecting' && user && remoteUser?.uid) {
          await addDoc(collection(db, 'users', remoteUser.uid, 'inbox'), {
            type: 'missed_call',
            callType,
            senderId: user.uid,
            senderName: userProfile?.name || user.displayName || 'Friend',
            senderUsername: userProfile?.username || '',
            senderPhotoURL: userProfile?.photoURL || user.photoURL || '',
            text: `Missed ${callType} call`,
            read: false,
            timestamp: Date.now()
          }).catch(() => {});
        }
      } catch {}
    }

    if (screenStreamRef.current) {
      try {
        screenStreamRef.current.getTracks().forEach((track) => track.stop());
      } catch {}
    }

    if (localStreamRef.current) {
      try {
        localStreamRef.current.getTracks().forEach((track) => {
          track.stop();
          track.enabled = false;
        });
      } catch {}
    }
    if (peerConnectionRef.current) {
      try {
        peerConnectionRef.current.close();
      } catch {}
    }
    onEndCall();
  };

  // Re-bind video element streams if view is swapped
  useEffect(() => {
    if (localVideoRef.current && localStreamRef.current) {
      localVideoRef.current.srcObject =
        isSwappedView && remoteStreamRef.current
          ? remoteStreamRef.current
          : localStreamRef.current;
    }
    if (remoteVideoRef.current && remoteStreamRef.current) {
      remoteVideoRef.current.srcObject =
        isSwappedView && localStreamRef.current
          ? localStreamRef.current
          : remoteStreamRef.current;
    }
  }, [isSwappedView, callStatus]);

  useEffect(() => {
    let pc: RTCPeerConnection;
    let localStream: MediaStream;
    let unsubCall: (() => void) | null = null;
    let unsubCandidates: (() => void) | null = null;
    let hasRemoteDescription = false;
    const pendingCandidates: RTCIceCandidateInit[] = [];

    const flushCandidates = async (peerConn: RTCPeerConnection) => {
      while (pendingCandidates.length > 0) {
        const cand = pendingCandidates.shift();
        if (cand) {
          try {
            await peerConn.addIceCandidate(new RTCIceCandidate(cand));
          } catch (e) {
            console.warn('Error adding queued candidate:', e);
          }
        }
      }
    };

    const startCall = async () => {
      try {
        try {
          localStream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true
            },
            video:
              callType === 'video'
                ? {
                    facingMode: 'user',
                    width: { ideal: 1280 },
                    height: { ideal: 720 }
                  }
                : false
          });
        } catch (mediaErr) {
          if (callType === 'video') {
            try {
              localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
            } catch {
              toast('Camera unavailable, falling back to voice call', {
                id: 'call-status-toast',
                duration: 2000
              });
              localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
              setIsVideoDisabled(true);
            }
          } else {
            throw mediaErr;
          }
        }
        localStreamRef.current = localStream;

        if (localVideoRef.current && callType === 'video') {
          localVideoRef.current.srcObject = localStream;
        }

        pc = new RTCPeerConnection(ICE_SERVERS);
        peerConnectionRef.current = pc;

        localStream.getTracks().forEach((track) => {
          pc.addTrack(track, localStream);
        });

        pc.ontrack = (event) => {
          if (event.streams && event.streams[0]) {
            remoteStreamRef.current = event.streams[0];
            if (remoteVideoRef.current) {
              remoteVideoRef.current.srcObject = event.streams[0];
              remoteVideoRef.current.play().catch(() => {});
            }
            setCallStatus('connected');
          }
        };

        pc.oniceconnectionstatechange = () => {
          if (pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed') {
            setCallStatus('connected');
          } else if (pc.iceConnectionState === 'failed' || pc.iceConnectionState === 'disconnected') {
            setTimeout(() => {
              if (pc.iceConnectionState === 'failed' && !isEndingRef.current) {
                toast.error('Connection lost', { id: 'call-status-toast' });
                endCall(true);
              }
            }, 4000);
          }
        };

        const callDocRef = doc(db, 'calls', callId);
        const callerCandidatesCol = collection(db, 'calls', callId, 'callerCandidates');
        const receiverCandidatesCol = collection(db, 'calls', callId, 'receiverCandidates');

        pc.onicecandidate = (event) => {
          if (event.candidate && !isEndingRef.current) {
            const candidateData = event.candidate.toJSON();
            const targetCol = isCaller ? callerCandidatesCol : receiverCandidatesCol;
            addDoc(targetCol, candidateData).catch(() => {});
          }
        };

        if (isCaller) {
          ringTimeoutRef.current = setTimeout(() => {
            if (callStatusRef.current === 'connecting' && !isEndingRef.current) {
              toast('No answer', { id: 'call-status-toast' });
              endCall(true);
            }
          }, 35000);

          const offerDesc = await pc.createOffer();
          await pc.setLocalDescription(offerDesc);

          await updateDoc(callDocRef, {
            offer: { type: offerDesc.type, sdp: offerDesc.sdp },
            status: 'calling'
          });

          unsubCall = onSnapshot(callDocRef, async (snapshot) => {
            const data = snapshot.data();
            if (!data) return;

            if (!hasRemoteDescription && data.answer && !pc.currentRemoteDescription) {
              try {
                const answerDesc = new RTCSessionDescription(data.answer);
                await pc.setRemoteDescription(answerDesc);
                hasRemoteDescription = true;
                await flushCandidates(pc);
                setCallStatus('connected');
              } catch (err) {
                console.error('Error setting answer remote description:', err);
              }
            }

            if (data.status === 'ended' || data.status === 'declined') {
              if (!isEndingRef.current) {
                toast(data.status === 'declined' ? 'Call declined' : 'Call ended', {
                  id: 'call-status-toast',
                  duration: 1500
                });
                endCall(false);
              }
            }
          });

          unsubCandidates = onSnapshot(receiverCandidatesCol, (snapshot) => {
            snapshot.docChanges().forEach((change) => {
              if (change.type === 'added' && !isEndingRef.current) {
                const candidateData = change.doc.data() as RTCIceCandidateInit;
                if (hasRemoteDescription && pc.remoteDescription) {
                  pc.addIceCandidate(new RTCIceCandidate(candidateData)).catch(console.error);
                } else {
                  pendingCandidates.push(candidateData);
                }
              }
            });
          });
        } else {
          unsubCall = onSnapshot(callDocRef, async (snapshot) => {
            const data = snapshot.data();
            if (!data) return;

            if (!hasRemoteDescription && data.offer && !pc.currentRemoteDescription) {
              try {
                const offerDesc = new RTCSessionDescription(data.offer);
                await pc.setRemoteDescription(offerDesc);
                hasRemoteDescription = true;
                await flushCandidates(pc);

                const answerDesc = await pc.createAnswer();
                await pc.setLocalDescription(answerDesc);

                await updateDoc(callDocRef, {
                  answer: { type: answerDesc.type, sdp: answerDesc.sdp },
                  status: 'ongoing'
                });
                setCallStatus('connected');
              } catch (err) {
                console.error('Error answering call:', err);
              }
            }

            if (data.status === 'ended') {
              if (!isEndingRef.current) {
                toast('Call ended', { id: 'call-status-toast', duration: 1500 });
                endCall(false);
              }
            }
          });

          unsubCandidates = onSnapshot(callerCandidatesCol, (snapshot) => {
            snapshot.docChanges().forEach((change) => {
              if (change.type === 'added' && !isEndingRef.current) {
                const candidateData = change.doc.data() as RTCIceCandidateInit;
                if (hasRemoteDescription && pc.remoteDescription) {
                  pc.addIceCandidate(new RTCIceCandidate(candidateData)).catch(console.error);
                } else {
                  pendingCandidates.push(candidateData);
                }
              }
            });
          });
        }
      } catch (err: any) {
        console.error('WebRTC initialization error:', err);
        toast.error('Call setup error: ' + (err?.message || 'Media access failed'), {
          id: 'call-status-toast'
        });
        endCall();
      }
    };

    startCall();

    return () => {
      if (unsubCall) unsubCall();
      if (unsubCandidates) unsubCandidates();
      if (ringTimeoutRef.current) clearTimeout(ringTimeoutRef.current);
      if (screenStreamRef.current) {
        screenStreamRef.current.getTracks().forEach((track) => track.stop());
      }
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => track.stop());
      }
      if (peerConnectionRef.current) {
        peerConnectionRef.current.close();
      }
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [callId, isCaller, callType]);

  useEffect(() => {
    if (callStatus === 'connected') {
      if (ringTimeoutRef.current) clearTimeout(ringTimeoutRef.current);
      timerRef.current = setInterval(() => {
        setCallDuration((prev) => prev + 1);
      }, 1000);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [callStatus]);

  const toggleMuteAudio = () => {
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach((track) => {
        track.enabled = !track.enabled;
      });
      setIsAudioMuted(!isAudioMuted);
    }
  };

  const toggleVideo = () => {
    if (localStreamRef.current) {
      localStreamRef.current.getVideoTracks().forEach((track) => {
        track.enabled = !track.enabled;
      });
      setIsVideoDisabled(!isVideoDisabled);
    }
  };

  // Switch between Front ('user') and Back ('environment') camera on Mobile
  const handleSwitchCamera = async () => {
    if (callType !== 'video' || isScreenSharing) return;
    const nextFacingMode = facingMode === 'user' ? 'environment' : 'user';
    try {
      const newVideoStream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: nextFacingMode },
          width: { ideal: 1280 },
          height: { ideal: 720 }
        },
        audio: false
      });

      const newVideoTrack = newVideoStream.getVideoTracks()[0];
      if (!newVideoTrack) return;

      const pc = peerConnectionRef.current;
      if (pc) {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) {
          await sender.replaceTrack(newVideoTrack);
        }
      }

      if (localStreamRef.current) {
        localStreamRef.current.getVideoTracks().forEach((t) => {
          t.stop();
          localStreamRef.current?.removeTrack(t);
        });
        localStreamRef.current.addTrack(newVideoTrack);
      }

      if (localVideoRef.current) {
        localVideoRef.current.srcObject = localStreamRef.current;
      }

      setFacingMode(nextFacingMode);
      setIsLocalMirrored(nextFacingMode === 'user');
      setIsVideoDisabled(false);
      toast.success(nextFacingMode === 'user' ? 'Switched to Front Camera' : 'Switched to Rear Camera', {
        id: 'camera-switch-toast',
        duration: 1500
      });
    } catch (err) {
      console.warn('Could not switch camera:', err);
      toast.error('Could not switch camera on this device');
    }
  };

  // Toggle Screen Sharing during a Video Call
  const handleToggleScreenShare = async () => {
    if (callType !== 'video') return;
    const pc = peerConnectionRef.current;
    if (!pc) return;

    if (isScreenSharing) {
      if (screenStreamRef.current) {
        screenStreamRef.current.getTracks().forEach((t) => t.stop());
        screenStreamRef.current = null;
      }
      const camTrack = localStreamRef.current?.getVideoTracks()[0];
      if (camTrack) {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) await sender.replaceTrack(camTrack);
      }
      if (localVideoRef.current && localStreamRef.current) {
        localVideoRef.current.srcObject = localStreamRef.current;
      }
      setIsScreenSharing(false);
      setIsLocalMirrored(facingMode === 'user');
      toast('Screen sharing stopped', { id: 'screen-toast', duration: 1500 });
    } else {
      try {
        const displayStream = await (navigator.mediaDevices as any).getDisplayMedia({
          video: true
        });
        const screenTrack = displayStream.getVideoTracks()[0];
        if (!screenTrack) return;

        screenStreamRef.current = displayStream;
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) {
          await sender.replaceTrack(screenTrack);
        }
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = displayStream;
        }
        setIsScreenSharing(true);
        setIsLocalMirrored(false);

        screenTrack.onended = () => {
          handleToggleScreenShare();
        };
        toast.success('Sharing your screen', { id: 'screen-toast', duration: 1500 });
      } catch {
        // User cancelled screen picker
      }
    }
  };

  const handleRotateRemoteVideo = () => {
    setRemoteRotation((prev) => ((prev + 90) % 360) as 0 | 90 | 180 | 270);
  };

  // Compute CSS transform for the main video and PIP video
  const mainVideoMirror = isSwappedView ? isLocalMirrored : isRemoteMirrored;
  const mainVideoRotation = isSwappedView ? 0 : remoteRotation;
  const pipVideoMirror = isSwappedView ? isRemoteMirrored : isLocalMirrored;
  const pipVideoRotation = isSwappedView ? remoteRotation : 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${callType === 'video' ? 'Video' : 'Audio'} call with ${remoteUser.name}`}
      className="fixed inset-0 z-50 bg-[#050814]/95 backdrop-blur-2xl flex flex-col items-center justify-between p-3 sm:p-6 text-text select-none pt-safe pb-safe overflow-hidden"
    >
      {/* Subtle Midnight Aurora ambient glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-60"
        style={{
          background:
            'radial-gradient(60% 45% at 20% 10%, rgba(121, 87, 255, 0.22), transparent 65%), radial-gradient(50% 40% at 85% 90%, rgba(50, 139, 255, 0.18), transparent 65%)'
        }}
      />

      {/* Top Header Bar */}
      <div className="relative z-20 w-full max-w-5xl flex flex-wrap justify-between items-center gap-2 pt-1">
        <div className="aurora-panel px-3.5 py-2 rounded-2xl flex items-center gap-3">
          <UserAvatar
            src={remoteUser.photoURL}
            name={remoteUser.name}
            size="sm"
            ring={callStatus === 'connected' ? 'aurora' : 'primary'}
          />
          <div>
            <h3 className="font-display font-bold text-sm sm:text-base leading-tight text-text">
              {remoteUser.name}
            </h3>
            <p className="text-xs text-text-secondary flex items-center gap-1.5 font-mono tabular-nums mt-0.5">
              <span
                className={`w-2 h-2 rounded-full ${
                  callStatus === 'connected' ? 'bg-emerald-400' : 'bg-accent'
                }`}
              />
              {callStatus === 'connected'
                ? formatCallDuration(callDuration)
                : isCaller
                  ? 'Calling...'
                  : 'Connecting...'}
            </p>
          </div>
        </div>

        {/* Video Orientation & Mirroring Quick Fix Bar */}
        {callType === 'video' && (
          <div className="aurora-panel flex items-center gap-1.5 px-2 py-1.5 rounded-2xl">
            <button
              type="button"
              onClick={() => {
                setIsRemoteMirrored((prev) => !prev);
                toast(!isRemoteMirrored ? 'Mirrored remote video' : 'Standard remote orientation', {
                  id: 'mirror-toast',
                  duration: 1200
                });
              }}
              aria-label="Flip or mirror remote video"
              className={`min-h-[36px] px-2.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all active:scale-95 ${
                isRemoteMirrored
                  ? 'bg-primary text-white shadow-aurora-sm'
                  : 'bg-white/[0.06] hover:bg-white/[0.12] text-text-secondary hover:text-text'
              }`}
              title="Flip / Mirror Remote Face"
            >
              <FlipHorizontal size={15} />
              <span className="hidden sm:inline">Flip</span>
            </button>

            <button
              type="button"
              onClick={handleRotateRemoteVideo}
              aria-label="Rotate remote video 90 degrees"
              className={`min-h-[36px] px-2.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all active:scale-95 ${
                remoteRotation !== 0
                  ? 'bg-primary text-white shadow-aurora-sm'
                  : 'bg-white/[0.06] hover:bg-white/[0.12] text-text-secondary hover:text-text'
              }`}
              title="Rotate Remote Video 90°"
            >
              <RotateCw size={15} />
              <span className="hidden sm:inline tabular-nums">
                {remoteRotation ? `${remoteRotation}°` : 'Rotate'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setIsObjectContain((prev) => !prev)}
              aria-label={isObjectContain ? 'Fill screen with video' : 'Fit full uncropped video'}
              className={`min-h-[36px] px-2.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all active:scale-95 ${
                isObjectContain
                  ? 'bg-primary text-white shadow-aurora-sm'
                  : 'bg-white/[0.06] hover:bg-white/[0.12] text-text-secondary hover:text-text'
              }`}
              title={isObjectContain ? 'Fill Screen' : 'Fit Full Uncropped Video'}
            >
              {isObjectContain ? <Maximize2 size={15} /> : <Minimize2 size={15} />}
              <span className="hidden sm:inline">{isObjectContain ? 'Fill' : 'Fit'}</span>
            </button>
          </div>
        )}
      </div>

      {/* Main Center Video / Audio Stage */}
      <div className="relative z-10 w-full max-w-5xl flex-1 my-3 flex items-center justify-center rounded-3xl overflow-hidden bg-background-secondary/80 border border-white/[0.09] shadow-panel">
        {/* Main Video Element - Keep mounted so browser never suspends audio */}
        <video
          ref={remoteVideoRef}
          autoPlay
          playsInline
          style={{
            transform: `${mainVideoMirror ? 'scaleX(-1)' : 'scaleX(1)'} rotate(${mainVideoRotation}deg)`
          }}
          className={
            callType === 'video' && callStatus === 'connected'
              ? `w-full h-full transition-transform duration-200 ${
                  isObjectContain ? 'object-contain bg-background' : 'object-cover'
                }`
              : 'absolute w-px h-px opacity-0 pointer-events-none'
          }
        />

        {/* Remote Audio / Connecting Stage */}
        {(callType === 'audio' || callStatus !== 'connected') && (
          <div className="flex flex-col items-center justify-center gap-5 text-center p-8 z-10">
            <div className="relative">
              <div
                aria-hidden="true"
                className={`absolute -inset-4 rounded-full bg-gradient-to-tr from-primary/30 via-secondary/20 to-accent/25 blur-xl transition-opacity duration-500 ${
                  callStatus === 'connecting' ? 'opacity-90' : 'opacity-60'
                }`}
              />
              <UserAvatar
                src={remoteUser.photoURL}
                name={remoteUser.name}
                size="xl"
                ring="aurora"
                className="relative z-10 shadow-aurora"
              />
              {callStatus === 'connecting' && (
                <div
                  aria-hidden="true"
                  className="absolute inset-0 rounded-full border-2 border-accent/60 animate-ping opacity-40 pointer-events-none"
                />
              )}
            </div>

            <div className="space-y-1">
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-text">
                {remoteUser.name}
              </h2>
              <p className="text-sm text-text-secondary">
                {callStatus === 'connected'
                  ? 'HD Voice Connected'
                  : isCaller
                    ? 'Ringing...'
                    : 'Establishing secure connection...'}
              </p>
            </div>

            {/* Subtle Voice Waveform Bars */}
            <div aria-hidden="true" className="flex items-center justify-center gap-1.5 h-8 mt-1">
              {WAVE_BAR_DELAYS.map((delay, idx) => (
                <span
                  key={idx}
                  style={{ animationDelay: `${delay}ms` }}
                  className={`w-1 rounded-full bg-gradient-to-t from-primary via-secondary to-accent transition-all ${
                    callStatus === 'connected' && !isAudioMuted
                      ? 'h-6 animate-wave-bar'
                      : 'h-2 opacity-40'
                  }`}
                />
              ))}
            </div>
          </div>
        )}

        {/* Local Picture-in-Picture Video (Self Preview - Clickable to Swap View) */}
        {callType === 'video' && (
          <button
            type="button"
            onClick={() => setIsSwappedView((prev) => !prev)}
            aria-label="Swap main and picture-in-picture video"
            title="Tap to swap main & self video"
            className="absolute bottom-4 right-4 sm:top-4 sm:bottom-auto sm:right-4 w-28 h-40 sm:w-36 sm:h-52 rounded-2xl overflow-hidden border border-white/25 hover:border-primary/80 shadow-panel bg-background/90 z-20 cursor-pointer group transition-all text-left"
          >
            <video
              ref={localVideoRef}
              autoPlay
              playsInline
              muted
              style={{
                transform: `${pipVideoMirror ? 'scaleX(-1)' : 'scaleX(1)'} rotate(${pipVideoRotation}deg)`
              }}
              className={`w-full h-full object-cover transition-transform duration-200 ${
                isVideoDisabled ? 'hidden' : 'block'
              }`}
            />
            {isVideoDisabled && (
              <div className="w-full h-full flex flex-col items-center justify-center text-xs text-text-secondary p-2 text-center bg-surface">
                <VideoOff size={22} className="mb-1.5 text-text-secondary/70" />
                <span>Camera Off</span>
              </div>
            )}
            <div className="absolute bottom-1.5 left-1.5 right-1.5 flex items-center justify-between px-2 py-1 rounded-lg bg-background/75 backdrop-blur-md border border-white/10 text-[10px] font-medium text-text">
              <span className="truncate">
                {isSwappedView ? remoteUser.name.split(' ')[0] : 'You'}
              </span>
              <ArrowLeftRight size={11} className="text-accent shrink-0 opacity-80 group-hover:opacity-100" />
            </div>
          </button>
        )}
      </div>

      {/* Bottom Floating Control Dock */}
      <div className="relative z-20 w-full max-w-lg flex items-center justify-center gap-3 sm:gap-4 py-3 px-4 sm:px-6 aurora-panel rounded-3xl mb-1">
        {/* Mute / Unmute Mic */}
        <button
          type="button"
          onClick={toggleMuteAudio}
          aria-label={isAudioMuted ? 'Unmute microphone' : 'Mute microphone'}
          aria-pressed={isAudioMuted}
          className={`w-12 h-12 sm:w-13 sm:h-13 rounded-full flex items-center justify-center transition-all active:scale-95 ${
            isAudioMuted
              ? 'bg-red-500/20 text-red-400 border border-red-500/40'
              : 'bg-white/[0.08] hover:bg-white/[0.16] text-text border border-white/[0.08]'
          }`}
          title={isAudioMuted ? 'Unmute Mic' : 'Mute Mic'}
        >
          {isAudioMuted ? <MicOff size={20} /> : <Mic size={20} />}
        </button>

        {/* Camera On / Off */}
        {callType === 'video' && (
          <button
            type="button"
            onClick={toggleVideo}
            aria-label={isVideoDisabled ? 'Turn on camera' : 'Turn off camera'}
            aria-pressed={isVideoDisabled}
            className={`w-12 h-12 sm:w-13 sm:h-13 rounded-full flex items-center justify-center transition-all active:scale-95 ${
              isVideoDisabled
                ? 'bg-red-500/20 text-red-400 border border-red-500/40'
                : 'bg-white/[0.08] hover:bg-white/[0.16] text-text border border-white/[0.08]'
            }`}
            title={isVideoDisabled ? 'Turn on Camera' : 'Turn off Camera'}
          >
            {isVideoDisabled ? <VideoOff size={20} /> : <Video size={20} />}
          </button>
        )}

        {/* Switch Front / Rear Camera */}
        {callType === 'video' && !isVideoDisabled && (
          <button
            type="button"
            onClick={handleSwitchCamera}
            aria-label="Switch front and rear camera"
            className="w-12 h-12 sm:w-13 sm:h-13 rounded-full bg-white/[0.08] hover:bg-white/[0.16] text-text border border-white/[0.08] flex items-center justify-center transition-all active:scale-95"
            title="Switch Front / Back Camera"
          >
            <RefreshCw size={20} />
          </button>
        )}

        {/* Mirror Self Camera Toggle */}
        {callType === 'video' && !isVideoDisabled && (
          <button
            type="button"
            onClick={() => setIsLocalMirrored((prev) => !prev)}
            aria-label="Toggle self-preview mirroring"
            aria-pressed={!isLocalMirrored}
            className={`w-12 h-12 sm:w-13 sm:h-13 rounded-full flex items-center justify-center transition-all active:scale-95 ${
              !isLocalMirrored
                ? 'bg-primary/25 text-accent border border-primary/50'
                : 'bg-white/[0.08] hover:bg-white/[0.16] text-text border border-white/[0.08]'
            }`}
            title="Toggle Self-Preview Mirroring"
          >
            <FlipHorizontal size={20} />
          </button>
        )}

        {/* Screen Share */}
        {callType === 'video' &&
          typeof navigator !== 'undefined' &&
          'getDisplayMedia' in (navigator.mediaDevices || {}) && (
            <button
              type="button"
              onClick={handleToggleScreenShare}
              aria-label={isScreenSharing ? 'Stop screen share' : 'Share screen'}
              aria-pressed={isScreenSharing}
              className={`hidden sm:flex w-12 h-12 sm:w-13 sm:h-13 rounded-full items-center justify-center transition-all active:scale-95 ${
                isScreenSharing
                  ? 'aurora-gradient-bg text-white shadow-aurora-sm'
                  : 'bg-white/[0.08] hover:bg-white/[0.16] text-text border border-white/[0.08]'
              }`}
              title={isScreenSharing ? 'Stop Screen Share' : 'Share Screen'}
            >
              <MonitorUp size={20} />
            </button>
          )}

        {/* End Call */}
        <button
          type="button"
          onClick={() => endCall(true)}
          aria-label="End call"
          className="w-13 h-13 sm:w-14 sm:h-14 rounded-full bg-red-600 hover:bg-red-500 text-white flex items-center justify-center transition-all shadow-lg shadow-red-900/40 active:scale-95"
          title="End Call"
        >
          <PhoneOff size={22} />
        </button>
      </div>
    </div>
  );
}
