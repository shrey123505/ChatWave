import { useState, useEffect, useRef, useMemo } from 'react';
import {
  collection,
  query,
  orderBy,
  onSnapshot,
  addDoc,
  deleteDoc,
  doc,
  serverTimestamp,
  updateDoc,
  setDoc,
  getDoc,
  increment,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuthStore } from '../../store/useAuthStore';
import {
  Send,
  ArrowLeft,
  Trash2,
  Smile,
  Reply,
  X,
  Paperclip,
  Mic,
  CheckCheck,
  Maximize2,
  Phone,
  Video,
  MoreVertical,
  BellOff,
  Bell,
  Ban,
  AlertTriangle,
  UserCheck,
  Lock,
  UserPlus,
  Search,
  Edit2,
  Copy,
  Check,
  PanelRight,
  Image as ImageIcon,
  Link2,
  ExternalLink,
} from 'lucide-react';
import { compressImage } from '../../utils/imageCompressor';
import {
  playNotificationSound,
  showSystemNotification,
  requestNotificationPermission,
} from '../../utils/notification';
import { formatPresence } from '../../hooks/usePresence';
import {
  cleanPresenceLabel,
  extractSharedMedia,
  isPresenceOnline,
  validateImageFile,
  shouldAutoRemoveDeletedConversation,
} from '../../utils/chatHelpers';
import VoiceMessagePlayer from './VoiceMessagePlayer';
import ReportUserModal from './ReportUserModal';
import UserAvatar from '../ui/UserAvatar';
import toast from 'react-hot-toast';

interface Message {
  id: string;
  senderId: string;
  senderName: string;
  text?: string;
  imageUrl?: string;
  audioUrl?: string;
  duration?: number;
  type?: 'text' | 'image' | 'audio';
  createdAt: any;
  seen?: boolean;
  isEdited?: boolean;
  replyTo?: {
    id: string;
    text?: string;
    imageUrl?: string;
    audioUrl?: string;
    senderName: string;
  };
  reaction?: string;
}

const QUICK_REACTIONS = ['❤️', '👍', '😂', '🔥', '👏', '😮'];
const EMOJI_PALETTE = [
  '😀', '😂', '🥰', '😎', '🤩', '🥳', '😭', '🙏', '🔥', '❤️',
  '✨', '👍', '👏', '🎉', '💯', '🚀', '💬', '⚡', '🌟', '🤝',
];

export default function ChatRoom({
  activeUser,
  onBack,
  onViewProfile,
  onStartCall,
}: {
  activeUser: any;
  onBack: () => void;
  onViewProfile: () => void;
  onStartCall: (type: 'video' | 'audio') => void;
}) {
  const { user, userProfile } = useAuthStore();
  const myPhoto = userProfile?.photoURL || user?.photoURL || '';
  const myName = userProfile?.name || user?.displayName || 'User';
  const myUsername = userProfile?.username || (user as any)?.username || '';

  const [messages, setMessages] = useState<Message[]>([]);
  const [inputText, setInputText] = useState('');
  const [replyingTo, setReplyingTo] = useState<Message | null>(null);
  const [editingMessage, setEditingMessage] = useState<Message | null>(null);
  const [selectedMessageId, setSelectedMessageId] = useState<string | null>(null);
  const [showReactionPickerFor, setShowReactionPickerFor] = useState<string | null>(null);
  const [showEmojiDrawer, setShowEmojiDrawer] = useState(false);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [pendingPhoto, setPendingPhoto] = useState<{
    dataUrl: string;
    fileName: string;
  } | null>(null);
  const [photoCaption, setPhotoCaption] = useState('');
  const [isPreparingPhoto, setIsPreparingPhoto] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);

  // Contextual Media Panel (Panel 4) — expandable on desktop without crowding smaller laptops
  const [showMediaPanel, setShowMediaPanel] = useState(false);
  const [mediaTab, setMediaTab] = useState<'photos' | 'voice' | 'links'>('photos');

  // In-Chat Message Search State
  const [showChatSearch, setShowChatSearch] = useState(false);
  const [chatSearchQuery, setChatSearchQuery] = useState('');

  // Real-time Presence & Active User Live Data
  const [liveUserData, setLiveUserData] = useState<any>(activeUser);

  // Typing Indicator States
  const [isOtherTyping, setIsOtherTyping] = useState(false);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Safety, Follow & Mute States
  const [isMuted, setIsMuted] = useState(false);
  const [isBlocked, setIsBlocked] = useState(false);
  const [isFollowing, setIsFollowing] = useState(false);
  const [followingLoading, setFollowingLoading] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [showDeleteChatConfirm, setShowDeleteChatConfirm] = useState(false);
  const [isDeletingChat, setIsDeletingChat] = useState(false);
  const [isPeerDeleted, setIsPeerDeleted] = useState(false);

  // Audio Recording States
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isInitialLoad = useRef(true);

  const chatId =
    user?.uid && activeUser?.uid ? [user.uid, activeUser.uid].sort().join('_') : null;

  const sharedMedia = useMemo(() => extractSharedMedia(messages), [messages]);

  useEffect(() => {
    setLiveUserData(activeUser);
    setIsPeerDeleted(false);
    setPendingPhoto(null);
    setPhotoCaption('');
    setShowReactionPickerFor(null);
    setSelectedMessageId(null);
  }, [activeUser]);

  // Dismiss reaction picker, menus, photo preview, or lightbox on Escape / outside click
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (showReactionPickerFor) {
        setShowReactionPickerFor(null);
        return;
      }
      if (previewImage) {
        setPreviewImage(null);
        return;
      }
      if (pendingPhoto && !isUploadingImage) {
        setPendingPhoto(null);
        setPhotoCaption('');
        return;
      }
      if (showMenu) {
        setShowMenu(false);
        return;
      }
      if (showEmojiDrawer) {
        setShowEmojiDrawer(false);
      }
    };

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (
        showReactionPickerFor &&
        !target.closest('[data-reaction-picker]') &&
        !target.closest('[data-reaction-trigger]')
      ) {
        setShowReactionPickerFor(null);
      }
      if (
        showMenu &&
        !target.closest('[data-chat-menu]') &&
        !target.closest('[data-chat-menu-trigger]')
      ) {
        setShowMenu(false);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, [showReactionPickerFor, previewImage, pendingPhoto, isUploadingImage, showMenu, showEmojiDrawer]);

  useEffect(() => {
    requestNotificationPermission().catch(() => {});
  }, []);

  // Check Mute Status & Blocked Status from localStorage/Firestore
  useEffect(() => {
    if (!chatId || !user?.uid || !activeUser?.uid) return;

    const muted = localStorage.getItem(`chatwave_muted_${chatId}`) === 'true';
    setIsMuted(muted);

    getDoc(doc(db, 'users', user.uid, 'blockedUsers', activeUser.uid)).then((d) => {
      setIsBlocked(d.exists());
    });

    getDoc(doc(db, 'users', activeUser.uid, 'followers', user.uid)).then((d) => {
      setIsFollowing(d.exists());
    });
  }, [chatId, user?.uid, activeUser?.uid]);

  // Handle Following directly from Chat
  const handleFollowFromChat = async () => {
    if (!user?.uid || !activeUser?.uid || followingLoading) return;
    setFollowingLoading(true);
    try {
      const followerRef = doc(db, 'users', activeUser.uid, 'followers', user.uid);
      const followingRef = doc(db, 'users', user.uid, 'following', activeUser.uid);
      await setDoc(followerRef, { followedAt: new Date().toISOString() });
      await setDoc(followingRef, { followedAt: new Date().toISOString() });
      await updateDoc(doc(db, 'users', activeUser.uid), {
        followersCount: increment(1),
      }).catch(() => {});
      await updateDoc(doc(db, 'users', user.uid), {
        followingCount: increment(1),
      }).catch(() => {});

      await addDoc(collection(db, 'users', activeUser.uid, 'inbox'), {
        type: 'follow',
        senderId: user.uid,
        senderName: myName,
        senderPhotoURL: myPhoto,
        text: 'Started following you',
        read: false,
        timestamp: Date.now(),
      }).catch(() => {});

      setIsFollowing(true);
      toast.success(
        `You are now following @${liveUserData?.username || activeUser?.username || 'user'}! Chat unlocked.`,
      );
    } catch (err: any) {
      toast.error('Failed to follow: ' + err.message);
    } finally {
      setFollowingLoading(false);
    }
  };

  const isPrivateLocked =
    liveUserData?.isPrivate && !isFollowing && user?.uid !== activeUser?.uid;

  // Real-time Listener for Active User's Presence (isOnline / lastSeen)
  useEffect(() => {
    if (!activeUser?.uid) return;
    const unsub = onSnapshot(doc(db, 'users', activeUser.uid), (docSnap) => {
      if (docSnap.exists()) {
        setIsPeerDeleted(false);
        setLiveUserData({ uid: docSnap.id, ...docSnap.data() });
      } else if (shouldAutoRemoveDeletedConversation(docSnap.exists(), docSnap.metadata.fromCache)) {
        setIsPeerDeleted(true);
      }
    });
    return () => unsub();
  }, [activeUser?.uid]);

  // Real-time Firestore Listener for Messages
  useEffect(() => {
    if (!chatId) return;
    isInitialLoad.current = true;

    const q = query(collection(db, 'chats', chatId, 'messages'), orderBy('createdAt', 'asc'));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const msgs = snapshot.docs.map((docSnap) => ({
          id: docSnap.id,
          ...docSnap.data(),
        })) as Message[];

        if (
          !isInitialLoad.current &&
          snapshot
            .docChanges()
            .some((change) => change.type === 'added' && change.doc.data().senderId === activeUser.uid)
        ) {
          const isChatMuted = localStorage.getItem(`chatwave_muted_${chatId}`) === 'true';
          if (!isChatMuted) {
            playNotificationSound();
          }

          const latestMsg = msgs[msgs.length - 1];
          if (latestMsg && document.hidden) {
            showSystemNotification(
              `${activeUser.name || 'Friend'} on ChatWave`,
              latestMsg.text || (latestMsg.imageUrl ? 'Sent a photo' : 'Sent a voice note'),
            );
          }
        }
        isInitialLoad.current = false;

        setMessages(msgs);

        if (user?.uid) {
          let markedAnySeen = false;
          snapshot.docs.forEach((d) => {
            const data = d.data();
            if (data.senderId === activeUser.uid && !data.seen) {
              markedAnySeen = true;
              updateDoc(doc(db, 'chats', chatId, 'messages', d.id), { seen: true }).catch(() => {});
            }
          });
          if (markedAnySeen && !document.hidden) {
            updateDoc(doc(db, 'users', user.uid, 'conversations', activeUser.uid), {
              unread: false,
            }).catch(() => {});
            updateDoc(doc(db, 'users', user.uid, 'inbox', activeUser.uid), {
              read: true,
              readAt: Date.now(),
            }).catch(() => {});
          }
        }
      },
      (err) => {
        console.error('Firestore message listener error:', err);
        toast.error('Real-time sync error: ' + err.message);
      },
    );

    return () => unsubscribe();
  }, [chatId, activeUser.uid, activeUser.name, user?.uid]);

  // Real-time Listener for Other User's Typing Indicator
  useEffect(() => {
    if (!chatId || !activeUser?.uid) return;

    const typingDocRef = doc(db, 'chats', chatId, 'typing', activeUser.uid);
    const unsubscribe = onSnapshot(typingDocRef, (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        const now = Date.now();
        if (data.isTyping && now - (data.timestamp || 0) < 4000) {
          setIsOtherTyping(true);
        } else {
          setIsOtherTyping(false);
        }
      } else {
        setIsOtherTyping(false);
      }
    });

    return () => unsubscribe();
  }, [chatId, activeUser?.uid]);

  // Auto-scroll ONLY the inner message list (never scrollIntoView, which pushes the top header off-screen on mobile Chrome)
  useEffect(() => {
    if (!chatSearchQuery && messagesContainerRef.current) {
      const container = messagesContainerRef.current;
      container.scrollTop = container.scrollHeight;
    }
  }, [messages, isOtherTyping, chatSearchQuery]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setInputText(val);

    if (!chatId || !user) return;

    const typingDocRef = doc(db, 'chats', chatId, 'typing', user.uid);
    setDoc(typingDocRef, { isTyping: true, timestamp: Date.now() }, { merge: true }).catch(() => {});

    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      setDoc(typingDocRef, { isTyping: false, timestamp: Date.now() }, { merge: true }).catch(
        () => {},
      );
    }, 2500);
  };

  const stopTypingImmediate = () => {
    if (!chatId || !user) return;
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    const typingDocRef = doc(db, 'chats', chatId, 'typing', user.uid);
    setDoc(typingDocRef, { isTyping: false, timestamp: Date.now() }, { merge: true }).catch(() => {});
  };

  const syncConversations = (previewText: string, messageType: 'text' | 'image' | 'audio') => {
    if (!user?.uid || !activeUser?.uid) return;
    const now = Date.now();

    const myConvRef = doc(db, 'users', user.uid, 'conversations', activeUser.uid);
    setDoc(
      myConvRef,
      {
        peerUid: activeUser.uid,
        peerName: liveUserData?.name || activeUser.name || 'User',
        peerUsername: liveUserData?.username || activeUser.username || '',
        peerPhotoURL: liveUserData?.photoURL || activeUser.photoURL || '',
        isPrivate: !!(liveUserData?.isPrivate ?? activeUser.isPrivate),
        isOnline: !!liveUserData?.isOnline,
        lastMessage: previewText,
        lastMessageType: messageType,
        lastMessageTime: now,
        unread: false,
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    ).catch(() => {});

    const peerConvRef = doc(db, 'users', activeUser.uid, 'conversations', user.uid);
    setDoc(
      peerConvRef,
      {
        peerUid: user.uid,
        peerName: myName,
        peerUsername: myUsername,
        peerPhotoURL: myPhoto,
        isPrivate: !!userProfile?.isPrivate,
        isOnline: true,
        lastMessage: previewText,
        lastMessageType: messageType,
        lastMessageTime: now,
        unread: true,
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    ).catch(() => {});
  };

  useEffect(() => {
    if (!user?.uid || !activeUser?.uid) return;
    updateDoc(doc(db, 'users', user.uid, 'conversations', activeUser.uid), {
      unread: false,
    }).catch(() => {});
    updateDoc(doc(db, 'users', user.uid, 'inbox', activeUser.uid), {
      read: true,
      readAt: Date.now(),
    }).catch(() => {});
  }, [user?.uid, activeUser?.uid]);

  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (isBlocked) {
      toast.error('Unblock user to send messages.');
      return;
    }

    const trimmed = inputText.trim();
    if (!trimmed || !chatId || !user) return;

    setInputText('');
    setShowEmojiDrawer(false);
    stopTypingImmediate();

    if (editingMessage) {
      const targetMsg = editingMessage;
      setEditingMessage(null);
      try {
        await updateDoc(doc(db, 'chats', chatId, 'messages', targetMsg.id), {
          text: trimmed,
          isEdited: true,
        });
        toast.success('Message updated');
      } catch (err: any) {
        toast.error('Failed to edit message: ' + err.message);
      }
      return;
    }

    const replySnapshot = replyingTo
      ? {
          id: replyingTo.id,
          text: replyingTo.text || (replyingTo.imageUrl ? 'Photo' : 'Voice Message'),
          senderName: replyingTo.senderName,
        }
      : null;
    setReplyingTo(null);

    try {
      await addDoc(collection(db, 'chats', chatId, 'messages'), {
        senderId: user.uid,
        senderName: myName,
        text: trimmed,
        type: 'text',
        seen: false,
        replyTo: replySnapshot,
        createdAt: serverTimestamp(),
      });

      syncConversations(trimmed, 'text');

      if (activeUser?.uid) {
        setDoc(
          doc(db, 'users', activeUser.uid, 'inbox', user.uid),
          {
            type: 'message',
            senderId: user.uid,
            senderName: myName,
            senderUsername: myUsername,
            senderPhotoURL: myPhoto,
            text: trimmed,
            read: false,
            timestamp: Date.now(),
          },
          { merge: true },
        ).catch(() => {});
      }
    } catch (err: any) {
      console.error('Failed to send message:', err);
      toast.error('Failed to send: ' + err.message);
    }
  };

  const handleImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (isBlocked) {
      toast.error('Unblock user to send photos.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    const file = e.target.files?.[0];
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (!file || !chatId || !user) return;

    const validation = validateImageFile(file);
    if (!validation.valid) {
      toast.error(validation.error || 'Please select a valid image file.');
      return;
    }

    setIsPreparingPhoto(true);
    try {
      const compressedBase64 = await compressImage(file, 800, 800, 0.72);
      setPendingPhoto({
        dataUrl: compressedBase64,
        fileName: file.name || 'photo.jpg',
      });
      setPhotoCaption('');
    } catch (err: any) {
      console.error('Failed to prepare image preview:', err);
      toast.error('Could not process image: ' + (err?.message || 'Unsupported format'));
    } finally {
      setIsPreparingPhoto(false);
    }
  };

  const handleCancelPendingPhoto = () => {
    if (isUploadingImage) return;
    setPendingPhoto(null);
    setPhotoCaption('');
  };

  const handleConfirmSendPhoto = async () => {
    if (!pendingPhoto || !chatId || !user || isUploadingImage) return;
    if (isBlocked) {
      toast.error('Unblock user to send photos.');
      return;
    }

    setIsUploadingImage(true);
    const toastId = toast.loading('Sending photo...');
    const trimmedCaption = photoCaption.trim();

    try {
      const replySnapshot = replyingTo
        ? {
            id: replyingTo.id,
            text: replyingTo.text || (replyingTo.imageUrl ? 'Photo' : 'Voice Message'),
            senderName: replyingTo.senderName,
          }
        : null;
      setReplyingTo(null);

      await addDoc(collection(db, 'chats', chatId, 'messages'), {
        senderId: user.uid,
        senderName: myName,
        imageUrl: pendingPhoto.dataUrl,
        ...(trimmedCaption ? { text: trimmedCaption } : {}),
        type: 'image',
        seen: false,
        replyTo: replySnapshot,
        createdAt: serverTimestamp(),
      });

      syncConversations(trimmedCaption || 'Photo', 'image');

      if (activeUser?.uid) {
        setDoc(
          doc(db, 'users', activeUser.uid, 'inbox', user.uid),
          {
            type: 'message',
            senderId: user.uid,
            senderName: myName,
            senderUsername: myUsername,
            senderPhotoURL: myPhoto,
            text: trimmedCaption ? `Photo: ${trimmedCaption}` : 'Sent a photo',
            read: false,
            timestamp: Date.now(),
          },
          { merge: true },
        ).catch(() => {});
      }

      setPendingPhoto(null);
      setPhotoCaption('');
      toast.success('Photo sent!', { id: toastId });
    } catch (err: any) {
      console.error('Failed to send image:', err);
      toast.error('Failed to send photo: ' + err.message, { id: toastId });
    } finally {
      setIsUploadingImage(false);
    }
  };

  const startRecording = async () => {
    if (isBlocked) {
      toast.error('Unblock user to record voice notes.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) audioChunksRef.current.push(event.data);
      };

      mediaRecorder.start();
      setIsRecording(true);
      setRecordingSeconds(0);

      recordingTimerRef.current = setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);
    } catch (err: any) {
      console.error('Mic access error:', err);
      toast.error('Microphone access denied.');
    }
  };

  const cancelRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      mediaRecorderRef.current.stream.getTracks().forEach((track) => track.stop());
    }
    if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
    setIsRecording(false);
    setRecordingSeconds(0);
    audioChunksRef.current = [];
  };

  const stopAndSendRecording = async () => {
    if (!mediaRecorderRef.current || !chatId || !user) return;

    if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
    const duration = recordingSeconds;

    mediaRecorderRef.current.onstop = async () => {
      const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
      mediaRecorderRef.current?.stream.getTracks().forEach((track) => track.stop());

      const reader = new FileReader();
      reader.readAsDataURL(audioBlob);
      reader.onloadend = async () => {
        const base64Audio = reader.result as string;

        try {
          await addDoc(collection(db, 'chats', chatId, 'messages'), {
            senderId: user.uid,
            senderName: myName,
            audioUrl: base64Audio,
            duration,
            type: 'audio',
            seen: false,
            createdAt: serverTimestamp(),
          });

          syncConversations('Voice note', 'audio');

          if (activeUser?.uid) {
            setDoc(
              doc(db, 'users', activeUser.uid, 'inbox', user.uid),
              {
                type: 'message',
                senderId: user.uid,
                senderName: myName,
                senderUsername: myUsername,
                senderPhotoURL: myPhoto,
                text: 'Sent a voice note',
                read: false,
                timestamp: Date.now(),
              },
              { merge: true },
            ).catch(() => {});
          }

          toast.success('Voice note sent!');
        } catch (err: any) {
          toast.error('Failed to send voice note: ' + err.message);
        }
      };
    };

    mediaRecorderRef.current.stop();
    setIsRecording(false);
    setRecordingSeconds(0);
  };

  const handleDeleteMessage = async (msgId: string) => {
    if (!chatId) return;
    setSelectedMessageId(null);
    try {
      await deleteDoc(doc(db, 'chats', chatId, 'messages', msgId));
      toast.success('Message deleted');
    } catch (err: any) {
      toast.error('Could not delete message: ' + err.message);
    }
  };

  const handleCopyMessage = (text?: string) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setSelectedMessageId(null);
    toast.success('Copied to clipboard', { duration: 1200 });
  };

  const handleStartEdit = (msg: Message) => {
    if (!msg.text) return;
    setEditingMessage(msg);
    setReplyingTo(null);
    setInputText(msg.text);
    setSelectedMessageId(null);
  };

  const handleReact = async (msgId: string, emoji: string) => {
    if (!chatId) return;
    setShowReactionPickerFor(null);
    setSelectedMessageId(null);
    try {
      const target = messages.find((m) => m.id === msgId);
      const nextReaction = target?.reaction === emoji ? '' : emoji;
      await updateDoc(doc(db, 'chats', chatId, 'messages', msgId), { reaction: nextReaction });
    } catch (err: any) {
      console.error('Reaction failed:', err);
    }
  };

  const handleConfirmClearChat = async () => {
    if (!chatId || messages.length === 0) return;
    setShowClearConfirm(false);
    try {
      const batch = writeBatch(db);
      messages.forEach((m) => {
        batch.delete(doc(db, 'chats', chatId, 'messages', m.id));
      });
      await batch.commit();
      toast.success('Chat history cleared');
    } catch (err: any) {
      toast.error('Could not clear chat: ' + err.message);
    }
  };

  const handleConfirmDeleteConversation = async () => {
    if (!user?.uid || !activeUser?.uid || isDeletingChat) return;
    setIsDeletingChat(true);
    try {
      if (chatId && messages.length > 0) {
        try {
          const batch = writeBatch(db);
          messages.forEach((m) => {
            batch.delete(doc(db, 'chats', chatId, 'messages', m.id));
          });
          await batch.commit();
        } catch {
          // Proceed even if messages are already empty or inaccessible
        }
      }

      await deleteDoc(doc(db, 'users', user.uid, 'conversations', activeUser.uid)).catch(() => {});
      await deleteDoc(doc(db, 'users', user.uid, 'inbox', activeUser.uid)).catch(() => {});

      setShowDeleteChatConfirm(false);
      toast.success('Conversation deleted');
      onBack();
    } catch (err: any) {
      toast.error('Could not delete conversation: ' + err.message);
    } finally {
      setIsDeletingChat(false);
    }
  };

  const toggleMute = () => {
    if (!chatId) return;
    const newMuted = !isMuted;
    setIsMuted(newMuted);
    localStorage.setItem(`chatwave_muted_${chatId}`, String(newMuted));
    toast.success(newMuted ? 'Notifications muted' : 'Notifications unmuted');
    setShowMenu(false);
  };

  const toggleBlock = async () => {
    if (!user || !activeUser?.uid) return;
    const newBlocked = !isBlocked;
    setIsBlocked(newBlocked);
    setShowMenu(false);

    try {
      const blockRef = doc(db, 'users', user.uid, 'blockedUsers', activeUser.uid);
      if (newBlocked) {
        await setDoc(blockRef, { blockedAt: new Date().toISOString() });
        toast.success(`Blocked @${activeUser.username || 'user'}`);
      } else {
        await deleteDoc(blockRef);
        toast.success(`Unblocked @${activeUser.username || 'user'}`);
      }
    } catch (e: any) {
      setIsBlocked(!newBlocked);
      toast.error('Failed to update block: ' + e.message);
    }
  };

  const formatMessageTime = (createdAt: any) => {
    if (!createdAt) return 'Now';
    const date = createdAt.toDate ? createdAt.toDate() : new Date(createdAt);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  const getMessageDateLabel = (createdAt: any) => {
    if (!createdAt) return null;
    const date = createdAt.toDate ? createdAt.toDate() : new Date(createdAt);
    const now = new Date();

    if (date.toDateString() === now.toDateString()) return 'Today';

    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';

    return date.toLocaleDateString([], {
      month: 'short',
      day: 'numeric',
      year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
    });
  };

  const presenceDisplay = formatPresence(
    liveUserData?.isOnline,
    liveUserData?.lastSeen,
    liveUserData?.hideLastSeen,
  );
  const cleanPresenceText = cleanPresenceLabel(presenceDisplay);
  const isPeerOnline = isPresenceOnline(liveUserData);

  const displayedMessages = chatSearchQuery.trim()
    ? messages.filter((m) =>
        (m.text || '').toLowerCase().includes(chatSearchQuery.trim().toLowerCase()),
      )
    : messages;

  return (
    <div className="flex-1 flex h-full min-h-0 w-full overflow-hidden bg-background/50 relative">
      {/* MAIN CHAT COLUMN (Panel 3) */}
      <div className="flex-1 flex flex-col h-full min-h-0 min-w-0 overflow-hidden relative">
        <input
          type="file"
          ref={fileInputRef}
          onChange={handleImageSelect}
          accept="image/*"
          aria-label="Upload photo"
          className="hidden"
          disabled={isUploadingImage || isPreparingPhoto}
        />

        {/* Conversation Header */}
        <header className="flex-shrink-0 sticky top-0 px-2.5 sm:px-5 py-2.5 sm:py-3 border-b border-white/[0.08] flex items-center justify-between gap-1.5 sm:gap-2 bg-background-secondary/95 backdrop-blur-2xl z-30 pt-safe">
          <div className="flex items-center gap-1.5 sm:gap-3 flex-1 min-w-0">
            <button
              type="button"
              onClick={onBack}
              aria-label="Back to conversations"
              className="md:hidden w-9 h-9 -ml-0.5 rounded-xl hover:bg-white/[0.08] active:bg-white/[0.12] text-text flex items-center justify-center transition-colors shrink-0"
            >
              <ArrowLeft size={20} />
            </button>

            <button
              type="button"
              onClick={onViewProfile}
              disabled={isPeerDeleted}
              className="flex items-center gap-2 sm:gap-3 text-left group flex-1 min-w-0 rounded-xl focus-visible:outline-primary disabled:cursor-default"
            >
              <UserAvatar
                src={isPeerDeleted ? '' : liveUserData?.photoURL}
                name={isPeerDeleted ? 'Deleted Account' : liveUserData?.name}
                size="sm"
                isOnline={!isPeerDeleted && isPeerOnline}
                showOfflineDot={!isPeerDeleted}
                ring="subtle"
              />

              <div className="flex-1 min-w-0">
                <h2 className="font-display font-bold text-text text-sm sm:text-[15px] group-hover:text-primary transition-colors truncate leading-snug">
                  {isPeerDeleted ? 'Deleted Account' : liveUserData?.name || 'User'}
                </h2>
                {isPeerDeleted ? (
                  <p className="text-[11px] sm:text-xs text-red-400 truncate">Account removed</p>
                ) : isOtherTyping ? (
                  <p className="text-xs text-accent font-medium flex items-center gap-1">
                    <span>Typing</span>
                    <span className="inline-flex gap-0.5">
                      <span className="animate-bounce">.</span>
                      <span className="animate-bounce [animation-delay:120ms]">.</span>
                      <span className="animate-bounce [animation-delay:240ms]">.</span>
                    </span>
                  </p>
                ) : (
                  <p className="text-[11px] sm:text-xs text-text-secondary truncate flex items-center gap-1.5">
                    {isPeerOnline ? (
                      <span className="text-emerald-400 font-medium">Online</span>
                    ) : (
                      <span>{cleanPresenceText || `@${liveUserData?.username || 'user'}`}</span>
                    )}
                  </p>
                )}
              </div>
            </button>
          </div>

          {/* Header Actions */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0 relative">
            <button
              type="button"
              onClick={() => {
                setShowChatSearch((prev) => !prev);
                setChatSearchQuery('');
              }}
              aria-label="Search in conversation"
              aria-pressed={showChatSearch}
              className={`w-9 h-9 sm:min-h-[40px] sm:min-w-[40px] rounded-xl flex items-center justify-center transition-all active:scale-95 ${
                showChatSearch
                  ? 'aurora-gradient-bg text-white shadow-aurora-sm'
                  : 'bg-white/[0.05] hover:bg-white/[0.1] text-text-secondary hover:text-text'
              }`}
              title="Search messages"
            >
              <Search size={16} />
            </button>

            {!isPeerDeleted && (
              <>
                <button
                  type="button"
                  onClick={() => onStartCall('audio')}
                  aria-label={`Start audio call with ${liveUserData?.name || 'user'}`}
                  className="w-9 h-9 sm:min-h-[40px] sm:min-w-[40px] rounded-xl bg-white/[0.05] hover:bg-primary/20 text-text hover:text-accent flex items-center justify-center transition-all active:scale-95"
                  title="Voice call"
                >
                  <Phone size={16} />
                </button>

                <button
                  type="button"
                  onClick={() => onStartCall('video')}
                  aria-label={`Start video call with ${liveUserData?.name || 'user'}`}
                  className="w-9 h-9 sm:min-h-[40px] sm:min-w-[40px] rounded-xl bg-white/[0.05] hover:bg-primary/20 text-text hover:text-accent flex items-center justify-center transition-all active:scale-95"
                  title="Video call"
                >
                  <Video size={16} />
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setShowMediaPanel((prev) => !prev)}
              aria-label="Toggle shared media panel"
              aria-expanded={showMediaPanel}
              className={`hidden xl:flex min-h-[40px] min-w-[40px] rounded-xl items-center justify-center transition-all active:scale-95 ${
                showMediaPanel
                  ? 'bg-primary/20 text-accent border border-primary/35'
                  : 'bg-white/[0.05] hover:bg-white/[0.1] text-text-secondary hover:text-text'
              }`}
              title="Shared media & details"
            >
              <PanelRight size={17} />
            </button>

            <button
              type="button"
              data-chat-menu-trigger="true"
              onClick={() => setShowMenu((prev) => !prev)}
              aria-label="More conversation options"
              aria-expanded={showMenu}
              className="w-9 h-9 sm:min-h-[40px] sm:min-w-[40px] rounded-xl hover:bg-white/[0.08] text-text-secondary hover:text-text flex items-center justify-center transition-colors"
              title="More options"
            >
              <MoreVertical size={17} />
            </button>

            {/* Dropdown Menu */}
            {showMenu && (
              <div
                data-chat-menu="true"
                className="absolute top-12 right-0 w-56 aurora-panel rounded-2xl p-1.5 z-50 text-xs text-text animate-aurora-in"
              >
                <button
                  type="button"
                  onClick={() => {
                    setShowMenu(false);
                    onViewProfile();
                  }}
                  className="w-full min-h-[40px] flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-white/[0.07] transition-colors text-left"
                >
                  <UserCheck size={15} className="text-primary" />
                  <span>View profile</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowMenu(false);
                    setShowMediaPanel((prev) => !prev);
                  }}
                  className="xl:hidden w-full min-h-[40px] flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-white/[0.07] transition-colors text-left"
                >
                  <ImageIcon size={15} className="text-accent" />
                  <span>{showMediaPanel ? 'Hide shared media' : 'Shared media'}</span>
                </button>
                <button
                  type="button"
                  onClick={toggleMute}
                  className="w-full min-h-[40px] flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-white/[0.07] transition-colors text-left"
                >
                  {isMuted ? (
                    <Bell size={15} className="text-emerald-400" />
                  ) : (
                    <BellOff size={15} className="text-text-secondary" />
                  )}
                  <span>{isMuted ? 'Unmute notifications' : 'Mute notifications'}</span>
                </button>
                {messages.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowMenu(false);
                      setShowClearConfirm(true);
                    }}
                    className="w-full min-h-[40px] flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-white/[0.07] text-text-secondary hover:text-text transition-colors text-left"
                  >
                    <Trash2 size={15} />
                    <span>Clear chat history</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setShowMenu(false);
                    setShowDeleteChatConfirm(true);
                  }}
                  className="w-full min-h-[40px] flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-red-500/15 text-red-400 transition-colors text-left font-medium"
                >
                  <Trash2 size={15} />
                  <span>Delete conversation</span>
                </button>
                {!isPeerDeleted && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setShowMenu(false);
                        setShowReportModal(true);
                      }}
                      className="w-full min-h-[40px] flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-white/[0.07] text-amber-300 transition-colors text-left"
                    >
                      <AlertTriangle size={15} />
                      <span>Report user</span>
                    </button>
                    <div className="my-1 border-t border-white/[0.08]" />
                    <button
                      type="button"
                      onClick={toggleBlock}
                      className="w-full min-h-[40px] flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-red-500/15 text-red-400 transition-colors text-left font-medium"
                    >
                      <Ban size={15} />
                      <span>{isBlocked ? 'Unblock user' : 'Block user'}</span>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </header>

        {/* Collapsible In-Chat Search Bar */}
        {showChatSearch && (
          <div className="flex-shrink-0 px-4 py-2.5 bg-background-secondary/95 border-b border-white/[0.08] flex items-center gap-2.5 z-10 animate-aurora-up">
            <Search size={15} className="text-accent shrink-0" />
            <input
              type="text"
              autoFocus
              value={chatSearchQuery}
              onChange={(e) => setChatSearchQuery(e.target.value)}
              placeholder="Search messages in this conversation..."
              aria-label="Search messages in this conversation"
              className="flex-1 bg-transparent text-sm text-text placeholder:text-text-secondary focus:outline-none"
            />
            {chatSearchQuery && (
              <span className="text-xs text-text-secondary font-mono tabular-nums">
                {displayedMessages.length} {displayedMessages.length === 1 ? 'match' : 'matches'}
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                setShowChatSearch(false);
                setChatSearchQuery('');
              }}
              aria-label="Close message search"
              className="p-1.5 rounded-lg hover:bg-white/[0.08] text-text-secondary hover:text-text"
            >
              <X size={15} />
            </button>
          </div>
        )}

        {/* Blocked Banner */}
        {isBlocked && (
          <div className="flex-shrink-0 py-2.5 px-4 bg-red-500/12 border-b border-red-500/25 flex items-center justify-between text-xs text-red-300">
            <span className="flex items-center gap-2">
              <Ban size={14} />
              <span>You have blocked this contact.</span>
            </span>
            <button
              type="button"
              onClick={toggleBlock}
              className="font-display font-semibold underline hover:text-white"
            >
              Unblock
            </button>
          </div>
        )}

        {/* Deleted Account Banner */}
        {isPeerDeleted && (
          <div className="flex-shrink-0 py-2.5 px-4 bg-red-500/12 border-b border-red-500/25 flex items-center justify-between gap-2 text-xs text-red-300">
            <span className="flex items-center gap-2 min-w-0">
              <AlertTriangle size={14} className="shrink-0" />
              <span className="truncate">This account no longer exists.</span>
            </span>
            <button
              type="button"
              onClick={() => setShowDeleteChatConfirm(true)}
              className="px-2.5 py-1 rounded-lg bg-red-500/20 hover:bg-red-500/30 font-display font-semibold text-red-200 shrink-0 transition-colors"
            >
              Remove chat
            </button>
          </div>
        )}

        {/* Messages Scroll Area */}
        <div
          ref={messagesContainerRef}
          onClick={() => {
            setSelectedMessageId(null);
            setShowReactionPickerFor(null);
            setShowMenu(false);
          }}
          className="flex-1 overflow-y-auto overscroll-contain px-3.5 sm:px-6 py-4 space-y-2 min-h-0 w-full"
        >
          {isPrivateLocked ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-8 space-y-5 animate-aurora-in">
              <div className="w-16 h-16 rounded-2xl bg-surface border border-primary/30 flex items-center justify-center shadow-aurora-sm">
                <Lock size={28} className="text-primary" />
              </div>
              <div className="space-y-1.5 max-w-sm">
                <h3 className="text-lg font-display font-bold text-text">Private Account</h3>
                <p className="text-sm text-text-secondary leading-relaxed">
                  @{liveUserData?.username || activeUser?.username} keeps their account private. Follow them to unlock messaging.
                </p>
              </div>
              <button
                type="button"
                onClick={handleFollowFromChat}
                disabled={followingLoading}
                className="aurora-btn-primary min-h-[44px] px-6 py-2.5 rounded-xl text-sm inline-flex items-center gap-2"
              >
                <UserPlus size={16} />
                <span>Follow @{liveUserData?.username || activeUser?.username}</span>
              </button>
            </div>
          ) : displayedMessages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-8 space-y-3">
              <UserAvatar
                src={liveUserData?.photoURL}
                name={liveUserData?.name}
                size="lg"
                ring="aurora"
              />
              <div className="space-y-1">
                <p className="font-display font-bold text-base text-text">
                  {chatSearchQuery ? 'No matching messages' : liveUserData?.name || 'New conversation'}
                </p>
                <p className="text-xs text-text-secondary max-w-xs leading-relaxed">
                  {chatSearchQuery
                    ? `No messages containing "${chatSearchQuery}".`
                    : `Send a message, photo, or voice note to start your conversation.`}
                </p>
              </div>
            </div>
          ) : (
            displayedMessages.map((msg, index) => {
              const isMe = msg.senderId === user?.uid;
              const isSelected = selectedMessageId === msg.id;

              const currentDateLabel = getMessageDateLabel(msg.createdAt);
              const prevMessage = index > 0 ? displayedMessages[index - 1] : null;
              const prevDateLabel = prevMessage ? getMessageDateLabel(prevMessage.createdAt) : null;
              const showDateDivider = currentDateLabel && currentDateLabel !== prevDateLabel;

              return (
                <div key={msg.id} className="w-full flex flex-col animate-aurora-up">
                  {showDateDivider && (
                    <div className="w-full flex items-center justify-center my-4 gap-3">
                      <div className="h-px flex-1 max-w-[80px] bg-white/[0.07]" />
                      <span className="text-[11px] font-display font-medium text-text-secondary">
                        {currentDateLabel}
                      </span>
                      <div className="h-px flex-1 max-w-[80px] bg-white/[0.07]" />
                    </div>
                  )}

                  <div className={`w-full flex ${isMe ? 'justify-end' : 'justify-start'} group my-0.5`}>
                    <div
                      className={`flex items-end gap-2 max-w-[86%] sm:max-w-[70%] ${
                        isMe ? 'flex-row-reverse' : 'flex-row'
                      }`}
                    >
                      {/* Message Bubble */}
                      <div
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedMessageId(isSelected ? null : msg.id);
                        }}
                        className={`relative rounded-2xl text-[14.5px] break-words transition-all duration-150 cursor-pointer ${
                          isMe
                            ? 'aurora-bubble-out text-white rounded-br-md shadow-aurora-sm'
                            : 'aurora-bubble-in text-text rounded-bl-md'
                        } ${msg.type === 'image' ? 'p-1.5' : 'px-4 py-2.5'} ${
                          isSelected ? 'ring-2 ring-accent/55' : ''
                        }`}
                      >
                        {/* Reply Quote Context */}
                        {msg.replyTo && (
                          <div
                            className={`text-xs px-3 py-1.5 mb-2 rounded-xl truncate ${
                              isMe
                                ? 'bg-black/20 text-white/90 border border-white/15'
                                : 'bg-background/60 text-text-secondary border border-white/[0.07]'
                            }`}
                          >
                            <span className="font-display font-semibold">{msg.replyTo.senderName}: </span>
                            <span>{msg.replyTo.text}</span>
                          </div>
                        )}

                        {/* Image Message */}
                        {msg.type === 'image' && msg.imageUrl && (
                          <div
                            className="relative group/img cursor-pointer overflow-hidden rounded-xl"
                            onClick={(e) => {
                              e.stopPropagation();
                              setPreviewImage(msg.imageUrl || null);
                            }}
                          >
                            <img
                              src={msg.imageUrl}
                              alt="Shared photo"
                              referrerPolicy="no-referrer"
                              className="max-h-72 w-full object-cover rounded-xl"
                              loading="lazy"
                            />
                            <div className="absolute inset-0 bg-black/35 opacity-0 group-hover/img:opacity-100 transition-opacity flex items-center justify-center">
                              <Maximize2 size={22} className="text-white" />
                            </div>
                          </div>
                        )}

                        {/* Audio Voice Note */}
                        {msg.type === 'audio' && msg.audioUrl && (
                          <div onClick={(e) => e.stopPropagation()}>
                            <VoiceMessagePlayer audioUrl={msg.audioUrl} isMe={isMe} />
                          </div>
                        )}

                        {/* Text Content */}
                        {msg.text && (
                          <p
                            className={
                              msg.type === 'image'
                                ? 'px-2.5 pt-2 pb-1 text-xs'
                                : 'leading-relaxed whitespace-pre-wrap'
                            }
                          >
                            {msg.text}
                          </p>
                        )}

                        {/* Timestamp & Read Receipts */}
                        <div
                          className={`flex items-center justify-end gap-1 text-[10px] mt-1 font-mono tabular-nums ${
                            isMe ? 'text-white/75' : 'text-text-secondary'
                          }`}
                        >
                          {msg.isEdited && <span className="italic opacity-80 mr-0.5">edited</span>}
                          <span>{formatMessageTime(msg.createdAt)}</span>
                          {isMe && (
                            <span aria-label={msg.seen ? 'Read' : 'Delivered'} title={msg.seen ? 'Read' : 'Delivered'}>
                              <CheckCheck
                                size={14}
                                className={msg.seen ? 'text-accent' : 'text-white/55'}
                              />
                            </span>
                          )}
                        </div>

                        {/* Floating Emoji Reaction */}
                        {msg.reaction && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleReact(msg.id, msg.reaction!);
                            }}
                            aria-label={`Remove ${msg.reaction} reaction`}
                            className="absolute -bottom-3 right-2.5 bg-surface-elevated border border-white/[0.15] rounded-full px-2 py-0.5 text-xs shadow-lg z-10 hover:scale-110 transition-transform"
                          >
                            {msg.reaction}
                          </button>
                        )}
                      </div>

                      {/* Quick Action Toolbar (Hover on Desktop / Tap on Mobile) */}
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className={`${
                          isSelected
                            ? 'opacity-100 flex'
                            : 'opacity-0 group-hover:opacity-100 hidden sm:flex'
                        } items-center gap-0.5 transition-opacity bg-surface/95 sm:bg-background-secondary/80 backdrop-blur-md px-1.5 py-1 rounded-xl border border-white/[0.08]`}
                      >
                        <button
                          type="button"
                          data-reaction-trigger="true"
                          onClick={() =>
                            setShowReactionPickerFor(showReactionPickerFor === msg.id ? null : msg.id)
                          }
                          aria-label="React to message"
                          aria-expanded={showReactionPickerFor === msg.id}
                          className="p-1.5 hover:bg-white/[0.08] rounded-lg text-text-secondary hover:text-text"
                          title="React"
                        >
                          <Smile size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setReplyingTo(msg);
                            setEditingMessage(null);
                            setSelectedMessageId(null);
                          }}
                          aria-label="Reply to message"
                          className="p-1.5 hover:bg-white/[0.08] rounded-lg text-text-secondary hover:text-text"
                          title="Reply"
                        >
                          <Reply size={14} />
                        </button>
                        {msg.text && (
                          <button
                            type="button"
                            onClick={() => handleCopyMessage(msg.text)}
                            aria-label="Copy message text"
                            className="p-1.5 hover:bg-white/[0.08] rounded-lg text-text-secondary hover:text-text"
                            title="Copy"
                          >
                            <Copy size={13} />
                          </button>
                        )}
                        {isMe && msg.type === 'text' && (
                          <button
                            type="button"
                            onClick={() => handleStartEdit(msg)}
                            aria-label="Edit message"
                            className="p-1.5 hover:bg-white/[0.08] rounded-lg text-text-secondary hover:text-accent"
                            title="Edit"
                          >
                            <Edit2 size={13} />
                          </button>
                        )}
                        {isMe && (
                          <button
                            type="button"
                            onClick={() => handleDeleteMessage(msg.id)}
                            aria-label="Delete message"
                            className="p-1.5 hover:bg-red-500/15 text-red-400 rounded-lg"
                            title="Delete"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Reaction Picker Popover */}
                  {showReactionPickerFor === msg.id && (
                    <div
                      data-reaction-picker="true"
                      role="toolbar"
                      aria-label="Choose emoji reaction"
                      onClick={(e) => e.stopPropagation()}
                      className={`my-1.5 px-2 py-1.5 aurora-panel rounded-2xl flex gap-1 z-20 animate-aurora-in ${
                        isMe ? 'self-end mr-2' : 'self-start ml-2'
                      }`}
                    >
                      {QUICK_REACTIONS.map((emoji) => (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => handleReact(msg.id, emoji)}
                          aria-label={`React with ${emoji}`}
                          className="w-8 h-8 rounded-xl hover:bg-white/[0.08] hover:scale-125 active:scale-95 transition-transform text-base flex items-center justify-center"
                        >
                          {emoji}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Reply / Edit Context Banner */}
        {(replyingTo || editingMessage) && (
          <div className="flex-shrink-0 px-4 py-2.5 bg-background-secondary/95 border-t border-white/[0.08] flex items-center justify-between text-xs z-10">
            <div className="truncate flex items-center gap-2 min-w-0">
              {editingMessage ? (
                <>
                  <Edit2 size={14} className="text-accent shrink-0" />
                  <span className="text-accent font-display font-semibold shrink-0">Editing:</span>
                  <span className="truncate text-text-secondary">{editingMessage.text}</span>
                </>
              ) : (
                <>
                  <Reply size={14} className="text-primary shrink-0" />
                  <span className="text-text-secondary shrink-0">
                    Replying to <strong className="text-text">{replyingTo?.senderName}</strong>:
                  </span>
                  <span className="truncate text-text-secondary">
                    {replyingTo?.text || (replyingTo?.imageUrl ? 'Photo' : 'Voice Message')}
                  </span>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setReplyingTo(null);
                if (editingMessage) {
                  setEditingMessage(null);
                  setInputText('');
                }
              }}
              aria-label="Cancel reply or edit"
              className="p-1.5 hover:bg-white/[0.08] rounded-lg text-text-secondary hover:text-text shrink-0"
            >
              <X size={14} />
            </button>
          </div>
        )}

        {/* Emoji Drawer */}
        {showEmojiDrawer && (
          <div className="flex-shrink-0 px-3.5 py-2.5 bg-background-secondary/95 border-t border-white/[0.08] flex items-center gap-1 overflow-x-auto no-scrollbar z-10">
            {EMOJI_PALETTE.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => setInputText((prev) => prev + emoji)}
                aria-label={`Insert ${emoji}`}
                className="w-9 h-9 text-lg hover:bg-white/[0.08] rounded-xl transition-transform active:scale-125 shrink-0 flex items-center justify-center"
              >
                {emoji}
              </button>
            ))}
          </div>
        )}

        {/* Photo Upload Preview Bar */}
        {pendingPhoto && (
          <div
            role="region"
            aria-label="Photo upload preview"
            className="flex-shrink-0 px-3.5 sm:px-5 py-3 bg-background-secondary/95 border-t border-primary/30 z-20 animate-aurora-up"
          >
            <div className="flex flex-col sm:flex-row sm:items-center gap-3 p-3 rounded-2xl bg-surface/90 border border-white/[0.09]">
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div className="relative w-16 h-16 rounded-xl overflow-hidden bg-background border border-white/[0.12] shrink-0">
                  <img
                    src={pendingPhoto.dataUrl}
                    alt="Selected photo preview"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-display font-semibold text-text truncate">
                      Photo ready to send
                    </p>
                    <span className="text-[11px] text-text-secondary truncate max-w-[140px]">
                      {pendingPhoto.fileName}
                    </span>
                  </div>
                  <input
                    type="text"
                    value={photoCaption}
                    onChange={(e) => setPhotoCaption(e.target.value.slice(0, 300))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleConfirmSendPhoto();
                      }
                    }}
                    placeholder="Add a caption... (optional)"
                    aria-label="Photo caption"
                    disabled={isUploadingImage}
                    className="aurora-input w-full min-h-[36px] px-3 py-1.5 text-xs rounded-xl"
                  />
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleCancelPendingPhoto}
                  disabled={isUploadingImage}
                  className="min-h-[38px] px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-xs font-display font-semibold text-text-secondary hover:text-text transition-colors disabled:opacity-40"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmSendPhoto}
                  disabled={isUploadingImage}
                  className="aurora-btn-primary min-h-[38px] px-4 py-2 rounded-xl text-xs inline-flex items-center gap-1.5"
                >
                  <Send size={13} />
                  <span>{isUploadingImage ? 'Sending...' : 'Send'}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Bottom Message Composer */}
        <div className="flex-shrink-0 px-3 sm:px-5 py-2.5 sm:py-3 border-t border-white/[0.08] bg-background-secondary/90 backdrop-blur-2xl z-20 pb-safe">
          {isPeerDeleted ? (
            <div className="flex items-center justify-between gap-3 py-2.5 px-4 bg-red-500/10 border border-red-500/20 rounded-xl text-xs text-red-300">
              <span>You can no longer send messages to this deleted account.</span>
              <button
                type="button"
                onClick={() => setShowDeleteChatConfirm(true)}
                className="font-display font-semibold text-red-200 hover:text-white underline shrink-0"
              >
                Delete chat
              </button>
            </div>
          ) : isBlocked ? (
            <div className="text-center py-2.5 px-4 bg-red-500/10 border border-red-500/20 rounded-xl text-xs text-red-300">
              Unblock this user to resume messaging.
            </div>
          ) : isPrivateLocked ? (
            <div className="flex items-center justify-between gap-3 p-3 bg-surface/90 border border-white/[0.08] rounded-2xl text-xs">
              <div className="flex items-center gap-2 text-text min-w-0">
                <Lock size={15} className="text-primary shrink-0" />
                <span className="truncate">
                  Follow <strong className="text-text">@{liveUserData?.username || activeUser?.username}</strong> to send messages.
                </span>
              </div>
              <button
                type="button"
                onClick={handleFollowFromChat}
                disabled={followingLoading}
                className="aurora-btn-primary px-4 py-2 rounded-xl text-xs inline-flex items-center gap-1.5 shrink-0"
              >
                <UserPlus size={14} />
                <span>Follow</span>
              </button>
            </div>
          ) : isRecording ? (
            <div className="flex items-center justify-between gap-3 bg-red-500/10 border border-red-500/30 rounded-2xl px-4 py-2">
              <div className="flex items-center gap-3 text-red-300">
                <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-ping" />
                <span className="font-display font-semibold text-sm">Recording voice note</span>
                <span className="font-mono tabular-nums text-sm font-semibold text-white">
                  0:{recordingSeconds < 10 ? '0' : ''}
                  {recordingSeconds}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={cancelRecording}
                  aria-label="Cancel voice recording"
                  className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-white/[0.08] text-text-secondary hover:text-red-400 flex items-center justify-center transition-colors"
                >
                  <Trash2 size={18} />
                </button>
                <button
                  type="button"
                  onClick={stopAndSendRecording}
                  aria-label="Send voice note"
                  className="aurora-btn-primary min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center"
                >
                  <Send size={16} />
                </button>
              </div>
            </div>
          ) : (
            <form
              onSubmit={handleSendMessage}
              className="flex items-center gap-1.5 sm:gap-2 bg-surface/80 border border-white/[0.09] focus-within:border-primary/60 rounded-2xl p-1.5 transition-colors"
            >
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploadingImage || isPreparingPhoto}
                aria-label="Attach photo"
                className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-white/[0.08] text-text-secondary hover:text-accent flex items-center justify-center transition-colors shrink-0 disabled:opacity-40"
                title="Send photo"
              >
                <Paperclip size={18} />
              </button>

              <input
                type="text"
                placeholder={editingMessage ? 'Edit your message...' : 'Type a message...'}
                aria-label={editingMessage ? 'Edit your message' : 'Type a message'}
                value={inputText}
                onChange={handleInputChange}
                onFocus={() => {
                  if (typeof window !== 'undefined' && window.scrollY !== 0) {
                    window.scrollTo(0, 0);
                  }
                  requestAnimationFrame(() => {
                    if (messagesContainerRef.current) {
                      messagesContainerRef.current.scrollTop = messagesContainerRef.current.scrollHeight;
                    }
                  });
                }}
                className="flex-1 bg-transparent px-2 py-2 text-sm text-text placeholder:text-text-secondary/65 focus:outline-none min-w-0"
              />

              <button
                type="button"
                onClick={() => setShowEmojiDrawer((prev) => !prev)}
                aria-label="Toggle emoji picker"
                aria-pressed={showEmojiDrawer}
                className={`min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center transition-colors shrink-0 ${
                  showEmojiDrawer
                    ? 'bg-primary/20 text-accent'
                    : 'hover:bg-white/[0.08] text-text-secondary hover:text-text'
                }`}
                title="Emoji"
              >
                <Smile size={18} />
              </button>

              {inputText.trim() ? (
                <button
                  type="submit"
                  aria-label={editingMessage ? 'Save edited message' : 'Send message'}
                  className="aurora-btn-primary min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center shrink-0"
                  title={editingMessage ? 'Save edit' : 'Send'}
                >
                  {editingMessage ? <Check size={18} /> : <Send size={17} />}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={startRecording}
                  aria-label="Record voice message"
                  className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-white/[0.08] text-text-secondary hover:text-accent flex items-center justify-center transition-colors shrink-0"
                  title="Record voice note"
                >
                  <Mic size={18} />
                </button>
              )}
            </form>
          )}
        </div>
      </div>

      {/* PANEL 4: CONTEXTUAL SHARED MEDIA PANEL (Expandable) */}
      {showMediaPanel && (
        <aside
          aria-label="Shared media and details"
          className="fixed inset-y-0 right-0 z-30 w-80 xl:static xl:w-[288px] flex-shrink-0 bg-background-secondary/95 xl:bg-background-secondary/75 backdrop-blur-2xl border-l border-white/[0.08] flex flex-col h-full animate-aurora-in"
        >
          <div className="px-4 py-3.5 border-b border-white/[0.08] flex items-center justify-between pt-safe">
            <h3 className="font-display font-bold text-sm text-text">Shared Media</h3>
            <button
              type="button"
              onClick={() => setShowMediaPanel(false)}
              aria-label="Close shared media panel"
              className="p-1.5 rounded-lg hover:bg-white/[0.08] text-text-secondary hover:text-text transition-colors"
            >
              <X size={16} />
            </button>
          </div>

          {/* Contact Summary */}
          <div className="p-4 border-b border-white/[0.07] flex items-center gap-3">
            <UserAvatar
              src={liveUserData?.photoURL}
              name={liveUserData?.name}
              size="md"
              isOnline={isPeerOnline}
              ring="aurora"
            />
            <div className="min-w-0 flex-1">
              <p className="font-display font-semibold text-sm text-text truncate">
                {liveUserData?.name || 'User'}
              </p>
              <p className="text-xs text-text-secondary truncate">
                @{liveUserData?.username || 'user'}
              </p>
            </div>
            <button
              type="button"
              onClick={onViewProfile}
              className="text-xs font-display font-semibold text-primary hover:text-accent transition-colors shrink-0"
            >
              Profile
            </button>
          </div>

          {/* Segmented Media Tabs */}
          <div
            role="tablist"
            aria-label="Shared media categories"
            className="grid grid-cols-3 border-b border-white/[0.07] px-3 pt-2"
          >
            {(
              [
                { id: 'photos', label: 'Photos', count: sharedMedia.photos.length },
                { id: 'voice', label: 'Voice', count: sharedMedia.voiceNotes.length },
                { id: 'links', label: 'Links', count: sharedMedia.links.length },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={mediaTab === tab.id}
                onClick={() => setMediaTab(tab.id)}
                className={`pb-2.5 text-xs font-display font-semibold border-b-2 transition-colors flex items-center justify-center gap-1 ${
                  mediaTab === tab.id
                    ? 'border-primary text-text'
                    : 'border-transparent text-text-secondary hover:text-text'
                }`}
              >
                <span>{tab.label}</span>
                {tab.count > 0 && (
                  <span className="font-mono tabular-nums text-[10px] text-text-secondary">
                    {tab.count}
                  </span>
                )}
              </button>
            ))}
          </div>

          {/* Media Tab Content */}
          <div className="flex-1 overflow-y-auto p-3.5">
            {mediaTab === 'photos' &&
              (sharedMedia.photos.length === 0 ? (
                <div className="py-12 text-center text-xs text-text-secondary space-y-2">
                  <ImageIcon size={24} className="mx-auto opacity-45 text-primary" />
                  <p>No shared photos in this chat yet.</p>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  {sharedMedia.photos.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setPreviewImage(item.imageUrl || null)}
                      className="aspect-square rounded-xl overflow-hidden bg-surface border border-white/[0.08] hover:border-primary/50 transition-all group"
                    >
                      <img
                        src={item.imageUrl}
                        alt="Shared media thumbnail"
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                      />
                    </button>
                  ))}
                </div>
              ))}

            {mediaTab === 'voice' &&
              (sharedMedia.voiceNotes.length === 0 ? (
                <div className="py-12 text-center text-xs text-text-secondary space-y-2">
                  <Mic size={24} className="mx-auto opacity-45 text-primary" />
                  <p>No voice notes shared yet.</p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {sharedMedia.voiceNotes.map((item) => (
                    <div
                      key={item.id}
                      className="p-2.5 rounded-2xl bg-surface/80 border border-white/[0.07]"
                    >
                      <p className="text-[11px] font-display font-medium text-text-secondary mb-1 truncate">
                        {item.senderName}
                      </p>
                      {item.audioUrl && (
                        <VoiceMessagePlayer audioUrl={item.audioUrl} isMe={false} />
                      )}
                    </div>
                  ))}
                </div>
              ))}

            {mediaTab === 'links' &&
              (sharedMedia.links.length === 0 ? (
                <div className="py-12 text-center text-xs text-text-secondary space-y-2">
                  <Link2 size={24} className="mx-auto opacity-45 text-primary" />
                  <p>Shared links will appear here automatically.</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {sharedMedia.links.map((link) => (
                    <a
                      key={link.id}
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block p-3 rounded-xl bg-surface/80 hover:bg-surface-elevated border border-white/[0.07] transition-colors group"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display font-semibold text-xs text-accent truncate">
                          {link.domain}
                        </span>
                        <ExternalLink
                          size={12}
                          className="text-text-secondary group-hover:text-text shrink-0"
                        />
                      </div>
                      <p className="text-[11px] text-text-secondary truncate mt-1">{link.url}</p>
                    </a>
                  ))}
                </div>
              ))}
          </div>
        </aside>
      )}

      {/* Fullscreen Image Lightbox */}
      {previewImage && (
        <div
          className="fixed inset-0 z-50 bg-black/92 backdrop-blur-lg flex items-center justify-center p-4"
          onClick={() => setPreviewImage(null)}
        >
          <button
            type="button"
            onClick={() => setPreviewImage(null)}
            aria-label="Close image preview"
            className="absolute top-5 right-5 min-h-[44px] min-w-[44px] rounded-full bg-white/10 text-white hover:bg-white/20 flex items-center justify-center transition-colors"
          >
            <X size={22} />
          </button>
          <img
            src={previewImage}
            alt="Enlarged shared photo"
            referrerPolicy="no-referrer"
            className="max-h-[88vh] max-w-[92vw] object-contain rounded-2xl shadow-panel"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}

      {/* Clear Chat Confirmation Modal (Replaces window.confirm for iframe safety) */}
      {showClearConfirm && (
        <div className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-md flex items-center justify-center p-4">
          <div className="aurora-panel w-full max-w-sm rounded-3xl p-6 space-y-4 text-center animate-aurora-in">
            <div className="w-12 h-12 rounded-2xl bg-red-500/15 border border-red-500/25 text-red-400 flex items-center justify-center mx-auto">
              <Trash2 size={22} />
            </div>
            <div className="space-y-1">
              <h3 className="font-display font-bold text-base text-text">Clear Chat History?</h3>
              <p className="text-xs text-text-secondary leading-relaxed">
                This will permanently remove all messages in this conversation.
              </p>
            </div>
            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setShowClearConfirm(false)}
                className="flex-1 min-h-[42px] rounded-xl bg-white/[0.06] hover:bg-white/[0.11] text-text text-xs font-display font-semibold transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmClearChat}
                className="flex-1 min-h-[42px] rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-display font-semibold transition-colors"
              >
                Clear All
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Entire Conversation Confirmation Modal */}
      {showDeleteChatConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Delete conversation"
          onClick={() => !isDeletingChat && setShowDeleteChatConfirm(false)}
          className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="aurora-panel w-full max-w-sm rounded-3xl p-6 space-y-4 text-center animate-aurora-in"
          >
            <div className="w-12 h-12 rounded-2xl bg-red-500/15 border border-red-500/25 text-red-400 flex items-center justify-center mx-auto">
              <Trash2 size={22} />
            </div>
            <div className="space-y-1">
              <h3 className="font-display font-bold text-base text-text">Delete Conversation?</h3>
              <p className="text-xs text-text-secondary leading-relaxed">
                This will remove{' '}
                <strong className="text-text">
                  {isPeerDeleted ? 'this deleted account' : liveUserData?.name || 'this chat'}
                </strong>{' '}
                from your chat list and delete the messages in this thread.
              </p>
            </div>
            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                disabled={isDeletingChat}
                onClick={() => setShowDeleteChatConfirm(false)}
                className="flex-1 min-h-[42px] rounded-xl bg-white/[0.06] hover:bg-white/[0.11] text-text text-xs font-display font-semibold transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeletingChat}
                onClick={handleConfirmDeleteConversation}
                className="flex-1 min-h-[42px] rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-display font-semibold transition-colors disabled:opacity-50"
              >
                {isDeletingChat ? 'Deleting...' : 'Delete Chat'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Report Modal */}
      {showReportModal && (
        <ReportUserModal
          targetUser={liveUserData}
          onClose={() => setShowReportModal(false)}
        />
      )}
    </div>
  );
}
