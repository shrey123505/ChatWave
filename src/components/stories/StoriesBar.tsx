import { useState, useEffect } from 'react';
import { collection, query, onSnapshot, doc, getDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuthStore } from '../../store/useAuthStore';
import { Plus, User as UserIcon } from 'lucide-react';

export interface Story {
  id: string;
  userId: string;
  userName: string;
  userUsername?: string;
  userPhotoURL?: string;
  mediaUrl: string;
  caption?: string;
  createdAt: string;
  expiresAt: number;
  viewers: string[];
  likes?: string[];
}

export interface StoryGroup {
  userId: string;
  userName: string;
  userUsername?: string;
  userPhotoURL?: string;
  stories: Story[];
  hasUnseen: boolean;
}

interface StoriesBarProps {
  onOpenCreate: () => void;
  onViewStory: (group: StoryGroup) => void;
}

export default function StoriesBar({ onOpenCreate, onViewStory }: StoriesBarProps) {
  const { user, userProfile } = useAuthStore();
  const [storyGroups, setStoryGroups] = useState<StoryGroup[]>([]);
  const [myGroup, setMyGroup] = useState<StoryGroup | null>(null);
  const [followingUids, setFollowingUids] = useState<Set<string>>(new Set());

  // 1. Subscribe to Current User's Following List (Privacy Shield)
  useEffect(() => {
    if (!user?.uid) return;

    const followingRef = collection(db, 'users', user.uid, 'following');
    const unsub = onSnapshot(
      followingRef,
      (snapshot) => {
        const uids = new Set<string>();
        snapshot.docs.forEach((d) => uids.add(d.id));
        setFollowingUids(uids);
      },
      (err) => {
        console.warn('Error subscribing to following list for stories:', err);
      },
    );

    return () => unsub();
  }, [user?.uid]);

  // 2. Real-time listener for active 24h stories
  useEffect(() => {
    if (!user?.uid) return;

    const q = query(collection(db, 'stories'));

    const unsubscribe = onSnapshot(q, async (snapshot) => {
      const now = Date.now();
      const activeStories: Story[] = [];

      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as Story;
        if (data.expiresAt && data.expiresAt > now) {
          activeStories.push({
            ...data,
            id: docSnap.id,
            viewers: Array.isArray(data.viewers) ? data.viewers : [],
          });
        }
      });

      activeStories.sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );

      const groupsMap = new Map<string, Story[]>();
      activeStories.forEach((s) => {
        const existing = groupsMap.get(s.userId) || [];
        existing.push(s);
        groupsMap.set(s.userId, existing);
      });

      let userOwnGroup: StoryGroup | null = null;
      const otherGroups: StoryGroup[] = [];

      for (const [uId, stories] of groupsMap.entries()) {
        const first = stories[0];

        if (uId === user.uid) {
          userOwnGroup = {
            userId: uId,
            userName: userProfile?.name || user.displayName || 'You',
            userUsername: userProfile?.username || 'you',
            userPhotoURL: userProfile?.photoURL || user.photoURL || first.userPhotoURL || '',
            stories,
            hasUnseen: false,
          };
        } else if (followingUids.has(uId)) {
          const hasUnseen = stories.some((s) => !s.viewers.includes(user.uid));

          let livePhoto = first.userPhotoURL || '';
          let liveName = first.userName || 'User';

          try {
            const uDoc = await getDoc(doc(db, 'users', uId));
            if (uDoc.exists()) {
              const uData = uDoc.data();
              if (uData.photoURL) livePhoto = uData.photoURL;
              if (uData.name) liveName = uData.name;
            }
          } catch {
            // Keep cached metadata
          }

          otherGroups.push({
            userId: uId,
            userName: liveName,
            userUsername: first.userUsername,
            userPhotoURL: livePhoto,
            stories,
            hasUnseen,
          });
        }
      }

      otherGroups.sort((a, b) => (b.hasUnseen ? 1 : 0) - (a.hasUnseen ? 1 : 0));

      setMyGroup(userOwnGroup);
      setStoryGroups(otherGroups);
    });

    return () => unsubscribe();
  }, [user?.uid, followingUids, userProfile]);

  const myPhoto = userProfile?.photoURL || user?.photoURL;

  return (
    <div className="flex-shrink-0 w-full border-b border-white/[0.07] px-3.5 pt-1.5 pb-3">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-display font-semibold text-text-secondary">Stories</span>
        <button
          type="button"
          onClick={onOpenCreate}
          className="text-[11px] font-display font-semibold text-accent hover:text-text transition-colors"
        >
          + Add
        </button>
      </div>

      <div className="overflow-x-auto no-scrollbar flex items-center gap-3.5">
        {/* Current User Story Ring */}
        <div className="flex flex-col items-center shrink-0">
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                if (myGroup && myGroup.stories.length > 0) {
                  onViewStory(myGroup);
                } else {
                  onOpenCreate();
                }
              }}
              aria-label={myGroup ? 'View your story' : 'Add a new story'}
              className={`w-[54px] h-[54px] rounded-full p-[2.5px] transition-transform active:scale-95 block ${
                myGroup && myGroup.stories.length > 0
                  ? 'aurora-story-ring shadow-aurora-sm'
                  : 'border border-dashed border-white/25 hover:border-primary/70'
              }`}
            >
              <div className="w-full h-full rounded-full overflow-hidden bg-surface flex items-center justify-center border-2 border-background-secondary">
                {myPhoto ? (
                  <img
                    src={myPhoto}
                    alt="Your story"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <UserIcon size={22} className="text-text-secondary" />
                )}
              </div>
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenCreate();
              }}
              aria-label="Create new story"
              className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full aurora-gradient-bg text-white flex items-center justify-center shadow-md border-2 border-background-secondary hover:scale-110 active:scale-95 transition-transform"
              title="Add to Story"
            >
              <Plus size={11} strokeWidth={3} />
            </button>
          </div>

          <span className="text-[11px] font-medium text-text-secondary mt-1.5 max-w-[60px] truncate text-center">
            {myGroup ? 'Your Story' : 'Your Story'}
          </span>
        </div>

        {/* Friends' Stories (Followed Contacts Only) */}
        {storyGroups.map((group) => (
          <button
            key={group.userId}
            type="button"
            onClick={() => onViewStory(group)}
            className="flex flex-col items-center shrink-0 group"
          >
            <div
              className={`w-[54px] h-[54px] rounded-full p-[2.5px] transition-transform duration-150 group-hover:scale-[1.04] active:scale-95 ${
                group.hasUnseen
                  ? 'aurora-story-ring shadow-aurora-sm'
                  : 'border border-white/[0.18]'
              }`}
            >
              <div className="w-full h-full rounded-full overflow-hidden bg-surface flex items-center justify-center border-2 border-background-secondary">
                {group.userPhotoURL ? (
                  <img
                    src={group.userPhotoURL}
                    alt={group.userName}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <UserIcon size={22} className="text-text-secondary" />
                )}
              </div>
            </div>
            <span
              className={`text-[11px] font-medium mt-1.5 max-w-[60px] truncate text-center ${
                group.hasUnseen ? 'text-text' : 'text-text-secondary'
              }`}
            >
              {group.userName.split(' ')[0]}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
