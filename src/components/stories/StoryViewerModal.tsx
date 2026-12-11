import { useState, useEffect, useRef } from 'react';
import {
  doc,
  updateDoc,
  deleteDoc,
  arrayUnion,
  arrayRemove,
  addDoc,
  collection,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuthStore } from '../../store/useAuthStore';
import { X, Trash2, Eye, ChevronLeft, ChevronRight, Heart, Send } from 'lucide-react';
import { toast } from 'react-hot-toast';
import UserAvatar from '../ui/UserAvatar';
import type { StoryGroup } from './StoriesBar';

interface StoryViewerModalProps {
  group: StoryGroup;
  onClose: () => void;
}

const STORY_REACTIONS = ['🔥', '❤️', '😂', '😍', '👏'];

export default function StoryViewerModal({ group, onClose }: StoryViewerModalProps) {
  const { user, userProfile } = useAuthStore();
  const [currentIndex, setCurrentIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const isPausedRef = useRef(isPaused || confirmDelete);
  isPausedRef.current = isPaused || confirmDelete;

  const stories = group.stories;
  const currentStory = stories[currentIndex];
  const isSelf = user?.uid === group.userId;

  const [hasLiked, setHasLiked] = useState<boolean>(false);
  const [likeCount, setLikeCount] = useState<number>(0);

  useEffect(() => {
    if (currentStory && user?.uid) {
      setHasLiked((currentStory.likes || []).includes(user.uid));
      setLikeCount(currentStory.likes?.length || 0);
    }
  }, [currentStory, user?.uid]);

  const handleToggleLike = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!currentStory || !user || isSelf) return;

    const newLiked = !hasLiked;
    setHasLiked(newLiked);
    setLikeCount((prev) => Math.max(0, prev + (newLiked ? 1 : -1)));

    try {
      const storyRef = doc(db, 'stories', currentStory.id);
      if (newLiked) {
        await updateDoc(storyRef, {
          likes: arrayUnion(user.uid),
        });

        await addDoc(collection(db, 'users', group.userId, 'inbox'), {
          type: 'story_like',
          senderId: user.uid,
          senderName: userProfile?.name || user.displayName || user.email || 'Someone',
          senderPhotoURL: userProfile?.photoURL || user.photoURL || '',
          text: 'Liked your story',
          storyId: currentStory.id,
          read: false,
          timestamp: Date.now(),
        }).catch(() => {});

        toast('Liked story', { id: 'story-like-toast', duration: 1500 });
      } else {
        await updateDoc(storyRef, {
          likes: arrayRemove(user.uid),
        });
      }
    } catch (err) {
      console.warn('Error updating story like:', err);
      setHasLiked(!newLiked);
      setLikeCount((prev) => Math.max(0, prev + (!newLiked ? 1 : -1)));
    }
  };

  const handleSendStoryReply = async (customText?: string) => {
    if (!user || !currentStory || isSelf || sendingReply) return;
    const textToSend = (customText ?? replyText).trim();
    if (!textToSend) return;

    setSendingReply(true);
    const chatId = [user.uid, group.userId].sort().join('_');
    const myName = userProfile?.name || user.displayName || 'Friend';
    const myPhoto = userProfile?.photoURL || user.photoURL || '';
    const myUsername = userProfile?.username || '';

    try {
      await addDoc(collection(db, 'chats', chatId, 'messages'), {
        senderId: user.uid,
        senderName: myName,
        text: textToSend,
        type: 'text',
        seen: false,
        replyTo: {
          id: currentStory.id,
          text: `Story: ${currentStory.caption || 'Photo'}`,
          senderName: group.userName,
        },
        createdAt: serverTimestamp(),
      });

      const now = Date.now();
      await setDoc(
        doc(db, 'users', user.uid, 'conversations', group.userId),
        {
          peerUid: group.userId,
          peerName: group.userName,
          peerUsername: group.userUsername || '',
          peerPhotoURL: group.userPhotoURL || '',
          lastMessage: textToSend,
          lastMessageType: 'text',
          lastMessageTime: now,
          unread: false,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      ).catch(() => {});

      await setDoc(
        doc(db, 'users', group.userId, 'conversations', user.uid),
        {
          peerUid: user.uid,
          peerName: myName,
          peerUsername: myUsername,
          peerPhotoURL: myPhoto,
          lastMessage: textToSend,
          lastMessageType: 'text',
          lastMessageTime: now,
          unread: true,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      ).catch(() => {});

      setReplyText('');
      setIsPaused(false);
      toast.success(`Reply sent to ${group.userName}`, { duration: 1500 });
    } catch (err: any) {
      toast.error('Could not send reply: ' + err.message);
    } finally {
      setSendingReply(false);
    }
  };

  const formatTimeAgo = (isoDate: string) => {
    try {
      const diffMs = Date.now() - new Date(isoDate).getTime();
      const diffMins = Math.floor(diffMs / 60000);
      if (diffMins < 1) return 'Just now';
      if (diffMins < 60) return `${diffMins}m ago`;
      const diffHours = Math.floor(diffMins / 60);
      return `${diffHours}h ago`;
    } catch {
      return '';
    }
  };

  useEffect(() => {
    if (!currentStory || !user || isSelf) return;

    if (!currentStory.viewers.includes(user.uid)) {
      const storyRef = doc(db, 'stories', currentStory.id);
      updateDoc(storyRef, {
        viewers: arrayUnion(user.uid),
      }).catch((err) => console.warn('Could not mark story as viewed:', err));
    }
  }, [currentStory, user, isSelf]);

  useEffect(() => {
    setProgress(0);
    const DURATION = 5000;
    const INTERVAL = 50;
    const step = (INTERVAL / DURATION) * 100;

    const timer = setInterval(() => {
      if (isPausedRef.current) return;

      setProgress((prev) => {
        if (prev >= 100) {
          clearInterval(timer);
          if (currentIndex < stories.length - 1) {
            setCurrentIndex((idx) => idx + 1);
            return 0;
          } else {
            onClose();
            return 100;
          }
        }
        return prev + step;
      });
    }, INTERVAL);

    return () => clearInterval(timer);
  }, [currentIndex, stories.length, onClose]);

  const handleNext = () => {
    if (currentIndex < stories.length - 1) {
      setCurrentIndex((idx) => idx + 1);
    } else {
      onClose();
    }
  };

  const handlePrev = () => {
    if (currentIndex > 0) {
      setCurrentIndex((idx) => idx - 1);
    }
  };

  const handleConfirmDeleteStory = async () => {
    if (!currentStory || !isSelf) return;
    setConfirmDelete(false);
    try {
      await deleteDoc(doc(db, 'stories', currentStory.id));
      toast.success('Story deleted');
      if (stories.length <= 1) {
        onClose();
      } else {
        handleNext();
      }
    } catch (err: any) {
      toast.error('Failed to delete story: ' + err.message);
    }
  };

  if (!currentStory) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-background/95 backdrop-blur-xl flex items-center justify-center select-none"
      onPointerDown={() => setIsPaused(true)}
      onPointerUp={() => {
        if (!replyText && !confirmDelete) setIsPaused(false);
      }}
    >
      <div className="relative w-full max-w-md h-full sm:h-[90vh] sm:rounded-3xl overflow-hidden bg-black flex flex-col justify-between shadow-panel border border-white/[0.1] animate-aurora-in">
        {/* Top Scrim & Controls */}
        <div className="absolute top-0 inset-x-0 z-30 p-4 bg-gradient-to-b from-black/85 via-black/45 to-transparent flex flex-col gap-3 pt-safe">
          {/* Aurora Progress Bars */}
          <div className="flex gap-1.5 w-full">
            {stories.map((s, idx) => (
              <div key={s.id} className="h-1 flex-1 bg-white/25 rounded-full overflow-hidden">
                <div
                  className="h-full aurora-gradient-bg transition-all duration-75"
                  style={{
                    width:
                      idx < currentIndex ? '100%' : idx === currentIndex ? `${progress}%` : '0%',
                  }}
                />
              </div>
            ))}
          </div>

          {/* Author Header */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5 min-w-0">
              <UserAvatar src={group.userPhotoURL} name={group.userName} size="sm" ring="aurora" />
              <div className="flex flex-col min-w-0">
                <span className="font-display font-semibold text-white text-sm truncate">
                  {group.userName}
                </span>
                <span className="text-[11px] text-white/70 font-mono tabular-nums">
                  {formatTimeAgo(currentStory.createdAt)}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {isSelf && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setConfirmDelete(true);
                  }}
                  aria-label="Delete story"
                  className="min-h-[38px] min-w-[38px] rounded-xl bg-black/45 hover:bg-red-500/30 text-white hover:text-red-300 flex items-center justify-center transition-colors"
                >
                  <Trash2 size={17} />
                </button>
              )}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onClose();
                }}
                aria-label="Close story viewer"
                className="min-h-[38px] min-w-[38px] rounded-xl bg-black/45 hover:bg-white/20 text-white flex items-center justify-center transition-colors"
              >
                <X size={19} />
              </button>
            </div>
          </div>
        </div>

        {/* Story Media Viewport */}
        <div className="relative w-full h-full flex items-center justify-center overflow-hidden">
          <img
            src={currentStory.mediaUrl}
            alt={currentStory.caption || 'Story photo'}
            referrerPolicy="no-referrer"
            className="w-full h-full object-contain pointer-events-none"
          />

          <div
            onClick={(e) => {
              e.stopPropagation();
              handlePrev();
            }}
            className="absolute left-0 inset-y-0 w-1/3 z-20 cursor-pointer"
          />
          <div
            onClick={(e) => {
              e.stopPropagation();
              handleNext();
            }}
            className="absolute right-0 inset-y-0 w-2/3 z-20 cursor-pointer"
          />

          {currentIndex > 0 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handlePrev();
              }}
              aria-label="Previous story"
              className="hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 z-30 w-9 h-9 rounded-full bg-black/55 hover:bg-black/75 text-white items-center justify-center backdrop-blur-sm border border-white/15"
            >
              <ChevronLeft size={20} />
            </button>
          )}
          {currentIndex < stories.length - 1 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleNext();
              }}
              aria-label="Next story"
              className="hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 z-30 w-9 h-9 rounded-full bg-black/55 hover:bg-black/75 text-white items-center justify-center backdrop-blur-sm border border-white/15"
            >
              <ChevronRight size={20} />
            </button>
          )}
        </div>

        {/* Bottom Bar: Caption, Reply & Stats */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute bottom-0 inset-x-0 z-30 p-4 bg-gradient-to-t from-black/95 via-black/70 to-transparent flex flex-col gap-3 pb-safe"
        >
          {currentStory.caption && (
            <div className="bg-black/60 backdrop-blur-md text-white text-sm px-4 py-2.5 rounded-2xl border border-white/10 text-center">
              {currentStory.caption}
            </div>
          )}

          {!isSelf && (
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center justify-center gap-2">
                {STORY_REACTIONS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => handleSendStoryReply(`Reacted ${emoji} to your story`)}
                    aria-label={`React with ${emoji}`}
                    className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-base flex items-center justify-center transition-transform active:scale-125"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSendStoryReply();
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  value={replyText}
                  onFocus={() => setIsPaused(true)}
                  onBlur={() => setIsPaused(false)}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder={`Reply to ${group.userName.split(' ')[0]}...`}
                  aria-label="Reply to story"
                  className="flex-1 min-h-[42px] bg-white/10 border border-white/20 rounded-2xl px-4 py-2 text-xs text-white placeholder:text-white/60 focus:outline-none focus:border-primary backdrop-blur-md"
                />
                {replyText.trim() && (
                  <button
                    type="submit"
                    disabled={sendingReply}
                    aria-label="Send story reply"
                    className="aurora-btn-primary min-h-[42px] min-w-[42px] rounded-2xl flex items-center justify-center"
                  >
                    <Send size={16} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleToggleLike}
                  aria-label={hasLiked ? 'Unlike story' : 'Like story'}
                  className={`min-h-[42px] px-3 rounded-2xl backdrop-blur-xl border transition-all active:scale-110 flex items-center gap-1.5 ${
                    hasLiked
                      ? 'bg-rose-500/25 border-rose-500/60 text-rose-400'
                      : 'bg-black/55 border-white/20 text-white hover:bg-white/20'
                  }`}
                >
                  <Heart
                    size={17}
                    className={hasLiked ? 'fill-rose-400 text-rose-400' : 'text-white'}
                  />
                  {likeCount > 0 && (
                    <span className="text-xs font-mono tabular-nums font-bold">{likeCount}</span>
                  )}
                </button>
              </form>
            </div>
          )}

          {isSelf && (
            <div className="flex items-center justify-center gap-5 text-xs text-white/90 font-medium py-1">
              <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                <Eye size={14} className="text-accent" />
                <span>{currentStory.viewers?.length || 0} views</span>
              </span>
              <span aria-hidden="true" className="text-white/30">·</span>
              <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                <Heart size={14} className="text-rose-400 fill-rose-400" />
                <span>
                  {likeCount} {likeCount === 1 ? 'like' : 'likes'}
                </span>
              </span>
            </div>
          )}
        </div>

        {/* Delete Story Confirmation Overlay */}
        {confirmDelete && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute inset-0 z-40 bg-black/80 backdrop-blur-md flex items-center justify-center p-6"
          >
            <div className="aurora-panel w-full max-w-xs rounded-3xl p-5 text-center space-y-4 animate-aurora-in">
              <h4 className="font-display font-bold text-base text-text">Delete this story?</h4>
              <p className="text-xs text-text-secondary">
                It will be removed immediately for all followers.
              </p>
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="flex-1 min-h-[40px] rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-xs font-display font-semibold text-text"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDeleteStory}
                  className="flex-1 min-h-[40px] rounded-xl bg-red-600 hover:bg-red-700 text-xs font-display font-semibold text-white"
                >
                  Delete
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
