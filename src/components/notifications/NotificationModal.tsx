import { useState, useEffect } from 'react';
import {
  collection,
  query,
  orderBy,
  onSnapshot,
  deleteDoc,
  doc,
  writeBatch,
  setDoc,
  updateDoc,
  increment,
  getDoc
} from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuthStore } from '../../store/useAuthStore';
import {
  X,
  Bell,
  Phone,
  Video,
  UserPlus,
  UserCheck,
  Heart,
  Trash2,
  PhoneMissed,
  Megaphone,
  MessageSquare,
  CheckCheck
} from 'lucide-react';
import toast from 'react-hot-toast';
import UserAvatar from '../ui/UserAvatar';
import { countUnreadNotifications, formatRelativeTime } from '../../utils/chatHelpers';

interface NotificationItem {
  id: string;
  type?: 'message' | 'missed_call' | 'follow' | 'story_like' | 'broadcast';
  senderId: string;
  senderName: string;
  senderUsername?: string;
  senderPhotoURL?: string;
  title?: string;
  text?: string;
  callType?: 'audio' | 'video';
  storyId?: string;
  timestamp: number;
  read?: boolean;
}

export default function NotificationModal({
  onClose,
  onStartCall,
  onSelectChat
}: {
  onClose: () => void;
  onStartCall: (targetUser: any, type: 'audio' | 'video') => void;
  onSelectChat: (targetUser: any) => void;
}) {
  const { user } = useAuthStore();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [followingMap, setFollowingMap] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    if (!user?.uid) return;

    const q = query(
      collection(db, 'users', user.uid, 'inbox'),
      orderBy('timestamp', 'desc')
    );

    const unsubscribe = onSnapshot(q, async (snap) => {
      const items = snap.docs.map((d) => ({
        id: d.id,
        ...d.data()
      })) as NotificationItem[];

      setNotifications(items);
      setLoading(false);

      const followItems = items.filter((i) => i.type === 'follow');
      if (followItems.length > 0) {
        const map: Record<string, boolean> = {};
        for (const item of followItems) {
          try {
            const check = await getDoc(doc(db, 'users', user.uid, 'following', item.senderId));
            map[item.senderId] = check.exists();
          } catch {}
        }
        setFollowingMap(map);
      }
    });

    return () => unsubscribe();
  }, [user?.uid]);

  const unreadCount = countUnreadNotifications(notifications);

  const markAsRead = async (notif: NotificationItem) => {
    if (!user?.uid || notif.read === true) return;
    setNotifications((prev) =>
      prev.map((item) => (item.id === notif.id ? { ...item, read: true } : item))
    );
    try {
      await updateDoc(doc(db, 'users', user.uid, 'inbox', notif.id), {
        read: true,
        readAt: Date.now()
      });
    } catch (err) {
      console.warn('Failed to mark notification as read:', err);
    }
  };

  const handleMarkAllRead = async () => {
    if (!user?.uid || unreadCount === 0) return;
    const unreadItems = notifications.filter((n) => n.read !== true);
    setNotifications((prev) => prev.map((item) => ({ ...item, read: true })));
    try {
      const batch = writeBatch(db);
      const now = Date.now();
      unreadItems.forEach((n) => {
        batch.update(doc(db, 'users', user.uid, 'inbox', n.id), {
          read: true,
          readAt: now
        });
      });
      await batch.commit();
      toast.success('All notifications marked as read');
    } catch (err: any) {
      toast.error('Failed to mark as read: ' + err.message);
    }
  };

  const handleDeleteItem = async (e: React.MouseEvent, notifId: string) => {
    e.stopPropagation();
    if (!user?.uid) return;
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'inbox', notifId));
    } catch {}
  };

  const handleClearAll = async () => {
    if (!user?.uid || notifications.length === 0) return;
    try {
      const batch = writeBatch(db);
      notifications.forEach((n) => {
        batch.delete(doc(db, 'users', user.uid, 'inbox', n.id));
      });
      await batch.commit();
      toast.success('All notifications cleared');
    } catch (err: any) {
      toast.error('Failed to clear: ' + err.message);
    }
  };

  const handleFollowBack = async (e: React.MouseEvent, notif: NotificationItem) => {
    e.stopPropagation();
    if (!user?.uid) return;
    markAsRead(notif);

    const targetUid = notif.senderId;
    const targetName = notif.senderName;

    try {
      const followerRef = doc(db, 'users', targetUid, 'followers', user.uid);
      const followingRef = doc(db, 'users', user.uid, 'following', targetUid);

      await setDoc(followerRef, { followedAt: new Date().toISOString() });
      await setDoc(followingRef, { followedAt: new Date().toISOString() });
      await updateDoc(doc(db, 'users', targetUid), { followersCount: increment(1) }).catch(() => {});
      await updateDoc(doc(db, 'users', user.uid), { followingCount: increment(1) }).catch(() => {});

      setFollowingMap((prev) => ({ ...prev, [targetUid]: true }));
      toast.success(`You are now following ${targetName}`);
    } catch (err: any) {
      toast.error('Failed to follow back: ' + err.message);
    }
  };

  const handleNotificationClick = async (n: NotificationItem) => {
    await markAsRead(n);
    if (n.type === 'broadcast') {
      return;
    }
    if (n.senderId) {
      onSelectChat({
        uid: n.senderId,
        name: n.senderName,
        username: n.senderUsername,
        photoURL: n.senderPhotoURL
      });
      onClose();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Notifications"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#050814]/80 backdrop-blur-lg"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="aurora-panel w-full max-w-md rounded-3xl overflow-hidden flex flex-col max-h-[85vh] text-text animate-aurora-scale-in"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/[0.08] flex justify-between items-center bg-background-secondary/70">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-primary/15 border border-primary/25 text-primary flex items-center justify-center">
              <Bell size={16} />
            </div>
            <div className="flex items-center gap-2">
              <h2 className="font-display font-bold text-base text-text">Notifications</h2>
              {unreadCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-md bg-rose-500/20 text-rose-300 text-xs font-mono tabular-nums font-semibold">
                  {unreadCount}
                </span>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="min-h-[36px] px-2.5 rounded-xl text-xs font-medium text-accent hover:bg-primary/15 transition-colors inline-flex items-center gap-1"
                title="Mark all as read"
              >
                <CheckCheck size={14} />
                <span className="hidden sm:inline">Read all</span>
              </button>
            )}
            {notifications.length > 0 && (
              <button
                type="button"
                onClick={handleClearAll}
                className="min-h-[36px] px-2.5 rounded-xl text-xs font-medium text-text-secondary hover:text-red-400 hover:bg-red-500/10 transition-colors"
              >
                Clear all
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close notifications"
              className="w-9 h-9 rounded-xl hover:bg-white/[0.08] flex items-center justify-center transition-colors text-text-secondary hover:text-text"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Notifications List */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {loading ? (
            <div className="p-10 text-center text-text-secondary text-xs flex flex-col items-center gap-3">
              <div className="animate-spin rounded-full h-6 w-6 border-2 border-primary border-t-transparent" />
              <span>Loading notifications...</span>
            </div>
          ) : notifications.length === 0 ? (
            <div className="p-12 text-center text-text-secondary space-y-2.5">
              <div className="w-12 h-12 rounded-2xl bg-surface-elevated border border-white/[0.08] flex items-center justify-center mx-auto text-primary/70">
                <Bell size={22} />
              </div>
              <p className="font-display font-semibold text-sm text-text">You're all caught up</p>
              <p className="text-xs text-text-secondary/80 max-w-xs mx-auto leading-relaxed">
                Missed calls, new followers, story likes, and messages will appear here.
              </p>
            </div>
          ) : (
            notifications.map((n) => {
              const isUnread = n.read !== true;
              return (
                <div
                  key={n.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => handleNotificationClick(n)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleNotificationClick(n);
                    }
                  }}
                  className={`p-3 border rounded-2xl transition-all flex items-center gap-3 cursor-pointer group ${
                    isUnread
                      ? 'bg-surface/90 hover:bg-surface-elevated border-primary/35'
                      : 'bg-surface/40 hover:bg-surface/75 border-white/[0.05] opacity-80'
                  }`}
                >
                  {/* Sender Avatar with Activity Icon Badge */}
                  <div className="relative shrink-0">
                    <UserAvatar
                      src={n.senderPhotoURL}
                      name={n.type === 'broadcast' ? 'ChatWave' : n.senderName}
                      size="md"
                      ring={isUnread ? 'primary' : 'subtle'}
                    />
                    <div className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full flex items-center justify-center text-white shadow-md border-2 border-background-secondary">
                      {n.type === 'missed_call' ? (
                        <div className="w-full h-full bg-red-600 rounded-full flex items-center justify-center">
                          <PhoneMissed size={10} />
                        </div>
                      ) : n.type === 'follow' ? (
                        <div className="w-full h-full bg-primary rounded-full flex items-center justify-center">
                          <UserPlus size={10} />
                        </div>
                      ) : n.type === 'story_like' ? (
                        <div className="w-full h-full bg-rose-500 rounded-full flex items-center justify-center">
                          <Heart size={10} className="fill-white" />
                        </div>
                      ) : n.type === 'broadcast' ? (
                        <div className="w-full h-full bg-amber-500 text-background rounded-full flex items-center justify-center">
                          <Megaphone size={10} />
                        </div>
                      ) : (
                        <div className="w-full h-full bg-secondary rounded-full flex items-center justify-center">
                          <MessageSquare size={10} />
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Content */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {isUnread && (
                          <span
                            aria-label="Unread notification"
                            className="w-2 h-2 rounded-full aurora-gradient-bg shrink-0"
                          />
                        )}
                        <h5 className="font-semibold text-xs text-text truncate">
                          {n.type === 'broadcast' ? 'Platform Announcement' : n.senderName || 'Friend'}
                        </h5>
                      </div>
                      <span className="text-[11px] font-mono tabular-nums text-text-secondary shrink-0">
                        {formatRelativeTime(n.timestamp)}
                      </span>
                    </div>
                    <p className="text-xs text-text-secondary truncate mt-0.5">
                      {n.type === 'missed_call' ? (
                        <span className="text-red-400 font-medium">
                          Missed {n.callType === 'video' ? 'video' : 'voice'} call
                        </span>
                      ) : n.type === 'follow' ? (
                        <span className="text-accent font-medium">Started following you</span>
                      ) : n.type === 'story_like' ? (
                        <span className="text-rose-400 font-medium">Liked your story</span>
                      ) : n.type === 'broadcast' ? (
                        <span className="text-amber-300 font-medium">
                          {n.title ? `${n.title}: ` : ''}
                          {n.text}
                        </span>
                      ) : (
                        n.text || 'Sent a message'
                      )}
                    </p>
                  </div>

                  {/* Interactive Action Buttons */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    {n.type === 'missed_call' && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          markAsRead(n);
                          onStartCall(
                            { uid: n.senderId, name: n.senderName, photoURL: n.senderPhotoURL },
                            n.callType || 'audio'
                          );
                          onClose();
                        }}
                        className="min-h-[34px] px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold flex items-center gap-1 active:scale-95 transition-all"
                        title="Call back"
                      >
                        {n.callType === 'video' ? <Video size={12} /> : <Phone size={12} />}
                        <span>Call</span>
                      </button>
                    )}

                    {n.type === 'follow' && (
                      <button
                        type="button"
                        onClick={(e) => handleFollowBack(e, n)}
                        className={`min-h-[34px] px-2.5 py-1.5 rounded-xl text-[11px] font-semibold flex items-center gap-1 active:scale-95 transition-all ${
                          followingMap[n.senderId]
                            ? 'bg-white/[0.08] text-text border border-white/15'
                            : 'aurora-btn-primary'
                        }`}
                      >
                        {followingMap[n.senderId] ? (
                          <>
                            <UserCheck size={12} /> Following
                          </>
                        ) : (
                          <>
                            <UserPlus size={12} /> Follow
                          </>
                        )}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={(e) => handleDeleteItem(e, n.id)}
                      aria-label="Delete notification"
                      className="w-8 h-8 flex items-center justify-center text-text-secondary hover:text-red-400 transition-colors rounded-lg hover:bg-white/[0.06] sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100"
                      title="Delete notification"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

