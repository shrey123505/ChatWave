import { useEffect, useRef } from 'react';
import { collection, doc, onSnapshot, query, updateDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuthStore } from '../store/useAuthStore';
import {
  playNotificationSound,
  showSystemNotification,
  requestNotificationPermission
} from '../utils/notification';
import toast from 'react-hot-toast';
import UserAvatar from '../components/ui/UserAvatar';

interface UseGlobalNotificationsProps {
  activeChatUid: string | null;
  onSelectChat: (chatUser: any) => void;
}

export function useGlobalNotifications({ activeChatUid, onSelectChat }: UseGlobalNotificationsProps) {
  const { user } = useAuthStore();
  const isInitialLoad = useRef(true);
  const activeChatUidRef = useRef(activeChatUid);
  activeChatUidRef.current = activeChatUid;

  // Request browser notification permissions on mount
  useEffect(() => {
    requestNotificationPermission().catch(() => {});
  }, []);

  // Listen to incoming messages in real-time across all chats
  useEffect(() => {
    if (!user?.uid) return;

    const inboxCol = collection(db, 'users', user.uid, 'inbox');
    const q = query(inboxCol);

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        if (isInitialLoad.current) {
          isInitialLoad.current = false;
          return;
        }

        snapshot.docChanges().forEach((change) => {
          if (change.type === 'added' || change.type === 'modified') {
            const data = change.doc.data();
            const senderId = data.senderId;

            if (data.read === true) return;
            if (senderId === user.uid) return;

            const now = Date.now();
            const msgTime = data.timestamp || 0;
            if (now - msgTime > 45000) return;

            const isCurrentChat = activeChatUidRef.current === senderId;
            const isBackgrounded = document.hidden;

            if (!isCurrentChat || isBackgrounded) {
              const markNotifRead = () => {
                updateDoc(doc(db, 'users', user.uid, 'inbox', change.doc.id), {
                  read: true,
                  readAt: Date.now()
                }).catch(() => {});
              };

              playNotificationSound();
              showSystemNotification(
                data.senderName || 'ChatWave Message',
                data.text || (data.imageUrl ? 'Sent a photo' : 'Sent a voice note'),
                data.senderPhotoURL || '/favicon.svg',
                () => {
                  markNotifRead();
                  onSelectChat({
                    uid: senderId,
                    name: data.senderName,
                    username: data.senderUsername,
                    photoURL: data.senderPhotoURL
                  });
                }
              );

              if (!isBackgrounded) {
                toast.custom(
                  (t) => (
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => {
                        toast.dismiss(t.id);
                        markNotifRead();
                        onSelectChat({
                          uid: senderId,
                          name: data.senderName,
                          username: data.senderUsername,
                          photoURL: data.senderPhotoURL
                        });
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          toast.dismiss(t.id);
                          markNotifRead();
                          onSelectChat({
                            uid: senderId,
                            name: data.senderName,
                            username: data.senderUsername,
                            photoURL: data.senderPhotoURL
                          });
                        }
                      }}
                      className={`max-w-md w-full aurora-panel border-primary/35 rounded-2xl p-3 flex items-center gap-3 cursor-pointer hover:border-primary/60 transition-all ${
                        t.visible ? 'animate-aurora-fade-up' : 'opacity-0'
                      }`}
                    >
                      <UserAvatar
                        src={data.senderPhotoURL}
                        name={data.senderName || 'User'}
                        size="sm"
                        ring="primary"
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-display font-bold text-text truncate flex items-center gap-1.5">
                          <span className="truncate">{data.senderName || 'New Message'}</span>
                          <span className="text-[10px] font-mono text-text-secondary font-normal shrink-0">
                            now
                          </span>
                        </p>
                        <p className="text-xs text-text-secondary truncate mt-0.5">
                          {data.text || (data.imageUrl ? 'Sent a photo' : 'Sent a voice note')}
                        </p>
                      </div>
                      <span className="aurora-btn-primary px-3 py-1.5 rounded-xl text-[11px] font-semibold shrink-0">
                        Open
                      </span>
                    </div>
                  ),
                  { duration: 4500 }
                );
              }
            }
          }
        });
      },
      (err) => {
        console.warn('Global notification listener error:', err);
      }
    );

    return () => unsubscribe();
  }, [user?.uid, onSelectChat]);
}
