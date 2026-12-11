import { useState, useEffect, useRef, useCallback } from 'react';
import {
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  updateDoc,
  setDoc,
  deleteDoc,
  increment,
  addDoc,
  collection
} from 'firebase/firestore';
import { db } from '../../lib/firebase';
import {
  X,
  ArrowLeft,
  Camera,
  Lock,
  Globe,
  MessageSquare,
  AlertCircle,
  UserPlus,
  UserCheck,
  Users,
  Settings as SettingsIcon,
  LogOut,
  Edit3,
  Ban,
  AlertTriangle,
  Eye,
  EyeOff,
  RefreshCw
} from 'lucide-react';
import { useAuthStore } from '../../store/useAuthStore';
import { formatPresence, signOutWithPresence } from '../../hooks/usePresence';
import {
  cleanPresenceLabel,
  isPresenceOnline,
  mergeProfileUpdate,
  resolveLiveFollowCount,
  validateImageFile
} from '../../utils/chatHelpers';
import EditProfileModal from './EditProfileModal';
import ReportUserModal from '../chat/ReportUserModal';
import AvatarCropModal from './AvatarCropModal';
import UserAvatar from '../ui/UserAvatar';
import toast from 'react-hot-toast';

export default function ProfileModal({
  initialProfile,
  targetUid,
  onClose,
  onStartChat,
  onSelectUser,
  onOpenSettings,
  embedded = false
}: {
  initialProfile?: any;
  targetUid?: string;
  onClose?: () => void;
  onStartChat?: (user: any) => void;
  onSelectUser?: (user: any) => void;
  onOpenSettings?: () => void;
  embedded?: boolean;
}) {
  const { user, userProfile, setUserProfile } = useAuthStore();
  const resolvedUid = targetUid || initialProfile?.uid || user?.uid;
  const isSelf = !targetUid || (Boolean(user?.uid) && resolvedUid === user?.uid);

  const [profile, setProfile] = useState<any>(() =>
    isSelf ? userProfile || initialProfile || null : initialProfile || null
  );
  const [loading, setLoading] = useState(() => !(isSelf ? userProfile || initialProfile : initialProfile));
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const [cropImageSrc, setCropImageSrc] = useState<string | null>(null);

  const [isFollowing, setIsFollowing] = useState(false);
  const [followingLoading, setFollowingLoading] = useState(false);
  const [isBlocked, setIsBlocked] = useState(false);
  const [blockLoading, setBlockLoading] = useState(false);

  const [showEditProfile, setShowEditProfile] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);

  // Live Followers / Following subcollection state
  const [followListTab, setFollowListTab] = useState<'followers' | 'following' | null>(null);
  const [followerIds, setFollowerIds] = useState<string[] | null>(null);
  const [followingIds, setFollowingIds] = useState<string[] | null>(null);
  const [followersUsers, setFollowersUsers] = useState<any[] | null>(null);
  const [followingUsers, setFollowingUsers] = useState<any[] | null>(null);
  const [followersListLoading, setFollowersListLoading] = useState(false);
  const [followingListLoading, setFollowingListLoading] = useState(false);
  const [followersListError, setFollowersListError] = useState<string | null>(null);
  const [followingListError, setFollowingListError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const syncedCountsRef = useRef<{ uid: string; followers: number; following: number } | null>(null);

  // Reset sub-view and follow states only when switching to a different profile UID
  useEffect(() => {
    setFollowListTab(null);
    setFollowerIds(null);
    setFollowingIds(null);
    setFollowersUsers(null);
    setFollowingUsers(null);
    setFollowersListError(null);
    setFollowingListError(null);
    syncedCountsRef.current = null;
  }, [resolvedUid]);

  // Keep own profile immediately aligned with global live userProfile store
  useEffect(() => {
    if (isSelf && userProfile && userProfile.uid === resolvedUid) {
      setProfile((prev: any) => mergeProfileUpdate(prev, userProfile));
      setLoading(false);
      setError(null);
    }
  }, [isSelf, userProfile, resolvedUid]);

  useEffect(() => {
    if (embedded) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (showEditProfile || showReportModal || cropImageSrc) return;
      if (followListTab) {
        setFollowListTab(null);
      } else {
        onClose?.();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [embedded, followListTab, onClose, showEditProfile, showReportModal, cropImageSrc]);

  // Real-time subscription to target profile document, follow/block status, and live followers/following subcollections
  useEffect(() => {
    if (!resolvedUid) {
      setLoading(false);
      setError('No user ID provided.');
      return;
    }

    if (initialProfile && initialProfile.uid === resolvedUid && initialProfile.name) {
      setProfile((prev: any) => (prev?.uid === resolvedUid ? prev : initialProfile));
      setLoading(false);
    }

    const unsubs: Array<() => void> = [];

    // 1. Live profile document listener
    const unsubProfile = onSnapshot(
      doc(db, 'users', resolvedUid),
      (snap) => {
        if (snap.exists()) {
          setProfile({ uid: snap.id, ...snap.data() });
          setError(null);
        } else if (!snap.metadata.fromCache) {
          setError('User profile not found.');
        }
        setLoading(false);
      },
      (err) => {
        console.error('Error subscribing to profile:', err);
        setLoading(false);
        setProfile((prev: any) => {
          if (!prev) {
            setError('Could not load profile: ' + (err?.message || 'Permission issue'));
          }
          return prev;
        });
      }
    );
    unsubs.push(unsubProfile);

    // 2. Live followers subcollection listener
    const unsubFollowers = onSnapshot(
      collection(db, 'users', resolvedUid, 'followers'),
      (snap) => {
        setFollowerIds(snap.docs.map((d) => d.id));
        setFollowersListError(null);
      },
      (err) => {
        console.warn('Followers subscription error:', err);
        setFollowersListError('Could not load followers list.');
      }
    );
    unsubs.push(unsubFollowers);

    // 3. Live following subcollection listener
    const unsubFollowing = onSnapshot(
      collection(db, 'users', resolvedUid, 'following'),
      (snap) => {
        setFollowingIds(snap.docs.map((d) => d.id));
        setFollowingListError(null);
      },
      (err) => {
        console.warn('Following subscription error:', err);
        setFollowingListError('Could not load following list.');
      }
    );
    unsubs.push(unsubFollowing);

    // 4. Live follow & block state when viewing someone else
    if (!isSelf && user?.uid) {
      const unsubIsFollowing = onSnapshot(
        doc(db, 'users', resolvedUid, 'followers', user.uid),
        (snap) => setIsFollowing(snap.exists()),
        () => {}
      );
      unsubs.push(unsubIsFollowing);

      const unsubIsBlocked = onSnapshot(
        doc(db, 'users', user.uid, 'blockedUsers', resolvedUid),
        (snap) => setIsBlocked(snap.exists()),
        () => {}
      );
      unsubs.push(unsubIsBlocked);
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [resolvedUid, isSelf, user?.uid]);

  const resolveFollowUserDocs = useCallback(
    async (uids: string[], tab: 'followers' | 'following') => {
      if (uids.length === 0) return [];
      const results = await Promise.all(
        uids.map(async (uid) => {
          try {
            const userSnap = await getDoc(doc(db, 'users', uid));
            if (userSnap.exists()) {
              return { uid: userSnap.id, ...userSnap.data() };
            }
            // Silently clean up confirmed-deleted accounts from own follow subcollections
            if (isSelf && user?.uid && !userSnap.metadata.fromCache) {
              deleteDoc(doc(db, 'users', user.uid, tab, uid)).catch(() => {});
            }
            return null;
          } catch {
            // Keep placeholder entry on transient read error so a temporary hiccup doesn't hide real followers
            return { uid, name: 'ChatWave User', username: 'user', photoURL: '' };
          }
        })
      );
      return results.filter(Boolean);
    },
    [isSelf, user?.uid]
  );

  // Resolve active user docs whenever followerIds updates
  useEffect(() => {
    if (followerIds === null) return;
    let cancelled = false;
    setFollowersListLoading(true);
    setFollowersListError(null);

    resolveFollowUserDocs(followerIds, 'followers')
      .then((users) => {
        if (!cancelled) {
          setFollowersUsers(users);
          setFollowersListLoading(false);
        }
      })
      .catch((err) => {
        console.error('Failed to resolve followers:', err);
        if (!cancelled) {
          setFollowersListError('Could not load followers list.');
          setFollowersListLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [followerIds, resolveFollowUserDocs]);

  // Resolve active user docs whenever followingIds updates
  useEffect(() => {
    if (followingIds === null) return;
    let cancelled = false;
    setFollowingListLoading(true);
    setFollowingListError(null);

    resolveFollowUserDocs(followingIds, 'following')
      .then((users) => {
        if (!cancelled) {
          setFollowingUsers(users);
          setFollowingListLoading(false);
        }
      })
      .catch((err) => {
        console.error('Failed to resolve following:', err);
        if (!cancelled) {
          setFollowingListError('Could not load following list.');
          setFollowingListLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [followingIds, resolveFollowUserDocs]);

  // Self-heal stale cached followersCount / followingCount on own user doc
  useEffect(() => {
    if (!isSelf || !user?.uid || !resolvedUid || resolvedUid !== user.uid) return;
    if (followersUsers === null || followingUsers === null || !profile) return;

    const exactFollowers = followersUsers.length;
    const exactFollowing = followingUsers.length;
    const cachedFollowers = typeof profile.followersCount === 'number' ? profile.followersCount : -1;
    const cachedFollowing = typeof profile.followingCount === 'number' ? profile.followingCount : -1;

    if (cachedFollowers === exactFollowers && cachedFollowing === exactFollowing) return;
    if (
      syncedCountsRef.current &&
      syncedCountsRef.current.uid === user.uid &&
      syncedCountsRef.current.followers === exactFollowers &&
      syncedCountsRef.current.following === exactFollowing
    ) {
      return;
    }

    syncedCountsRef.current = {
      uid: user.uid,
      followers: exactFollowers,
      following: exactFollowing
    };

    updateDoc(doc(db, 'users', user.uid), {
      followersCount: exactFollowers,
      followingCount: exactFollowing
    }).catch(() => {});
  }, [isSelf, user?.uid, resolvedUid, followersUsers, followingUsers, profile]);

  const handleRetryFollowList = async (tab: 'followers' | 'following') => {
    if (!resolvedUid) return;
    const setTabLoading = tab === 'followers' ? setFollowersListLoading : setFollowingListLoading;
    const setTabError = tab === 'followers' ? setFollowersListError : setFollowingListError;
    const setTabIds = tab === 'followers' ? setFollowerIds : setFollowingIds;
    const setTabUsers = tab === 'followers' ? setFollowersUsers : setFollowingUsers;

    setTabLoading(true);
    setTabError(null);
    try {
      const snap = await getDocs(collection(db, 'users', resolvedUid, tab));
      const uids = snap.docs.map((d) => d.id);
      setTabIds(uids);
      const users = await resolveFollowUserDocs(uids, tab);
      setTabUsers(users);
    } catch (err: any) {
      console.error(`Failed to refresh ${tab}:`, err);
      setTabError(`Could not load ${tab} list.`);
      toast.error(`Could not load ${tab} list.`);
    } finally {
      setTabLoading(false);
    }
  };

  const handleOpenFollowList = (tab: 'followers' | 'following') => {
    if (!resolvedUid) return;
    setFollowListTab(tab);
    const hasError = tab === 'followers' ? Boolean(followersListError) : Boolean(followingListError);
    const hasIds = tab === 'followers' ? followerIds !== null : followingIds !== null;
    if (hasError || !hasIds) {
      void handleRetryFollowList(tab);
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!isSelf) return;
    const file = e.target.files?.[0];
    if (!file) return;

    const validation = validateImageFile(file);
    if (!validation.valid) {
      toast.error(validation.error || 'Please choose a valid image file.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      setCropImageSrc(reader.result as string);
    };
    reader.readAsDataURL(file);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleSaveCroppedPhoto = async (croppedBase64: string) => {
    if (!user) return;
    setUploading(true);
    const toastId = toast.loading('Saving profile picture...');

    try {
      await updateDoc(doc(db, 'users', user.uid), { photoURL: croppedBase64 });

      // Update profile stores cleanly without touching or spreading Firebase Auth's `user` instance
      setUserProfile(mergeProfileUpdate(userProfile || profile, { uid: user.uid, photoURL: croppedBase64 }));
      setProfile((prev: any) => mergeProfileUpdate(prev, { uid: user.uid, photoURL: croppedBase64 }));

      toast.success('Profile picture updated!', { id: toastId });
    } catch (err: any) {
      console.error('Failed to save profile picture:', err);
      toast.error('Failed to update picture: ' + (err?.message || 'Permission error'), { id: toastId });
      throw err;
    } finally {
      setUploading(false);
    }
  };

  const handleToggleFollow = async () => {
    if (!user || !resolvedUid || isSelf || followingLoading) return;
    setFollowingLoading(true);

    const newFollowingState = !isFollowing;
    setIsFollowing(newFollowingState);

    try {
      const followerRef = doc(db, 'users', resolvedUid, 'followers', user.uid);
      const followingRef = doc(db, 'users', user.uid, 'following', resolvedUid);

      if (newFollowingState) {
        await setDoc(followerRef, { followedAt: new Date().toISOString() });
        await setDoc(followingRef, { followedAt: new Date().toISOString() });
        // Cached counter updates are best-effort; live subcollection listeners keep counts authoritative
        await updateDoc(doc(db, 'users', resolvedUid), { followersCount: increment(1) }).catch(() => {});
        await updateDoc(doc(db, 'users', user.uid), { followingCount: increment(1) }).catch(() => {});

        await addDoc(collection(db, 'users', resolvedUid, 'inbox'), {
          type: 'follow',
          senderId: user.uid,
          senderName: userProfile?.name || user.displayName || user.email || 'Someone',
          senderPhotoURL: userProfile?.photoURL || user.photoURL || '',
          text: 'Started following you',
          read: false,
          timestamp: Date.now()
        }).catch(() => {});

        toast.success(`Followed @${profile?.username || 'user'}`);
      } else {
        await deleteDoc(followerRef);
        await deleteDoc(followingRef);
        await updateDoc(doc(db, 'users', resolvedUid), { followersCount: increment(-1) }).catch(() => {});
        await updateDoc(doc(db, 'users', user.uid), { followingCount: increment(-1) }).catch(() => {});
        toast(`Unfollowed @${profile?.username || 'user'}`);
      }
    } catch (err: any) {
      console.error('Follow action failed:', err);
      setIsFollowing(!newFollowingState);
      toast.error('Failed to update follow status: ' + (err?.message || 'Permission error'));
    } finally {
      setFollowingLoading(false);
    }
  };

  const handleToggleBlock = async () => {
    if (!user || !resolvedUid || isSelf || blockLoading) return;
    setBlockLoading(true);

    const newBlockedState = !isBlocked;
    setIsBlocked(newBlockedState);

    try {
      const blockRef = doc(db, 'users', user.uid, 'blockedUsers', resolvedUid);
      if (newBlockedState) {
        await setDoc(blockRef, { blockedAt: new Date().toISOString() });
        toast.success(`Blocked @${profile?.username || 'user'}`);
      } else {
        await deleteDoc(blockRef);
        toast.success(`Unblocked @${profile?.username || 'user'}`);
      }
    } catch (err: any) {
      setIsBlocked(!newBlockedState);
      toast.error('Failed to update block status: ' + err.message);
    } finally {
      setBlockLoading(false);
    }
  };

  const togglePrivacy = async () => {
    if (!isSelf || !user || !profile) return;
    const newPrivacy = !profile.isPrivate;
    setProfile((prev: any) => ({ ...prev, isPrivate: newPrivacy }));
    try {
      await updateDoc(doc(db, 'users', user.uid), { isPrivate: newPrivacy });
      toast.success(`Profile is now ${newPrivacy ? 'Private' : 'Public'}`);
    } catch {
      setProfile((prev: any) => ({ ...prev, isPrivate: !newPrivacy }));
      toast.error('Failed to update privacy setting.');
    }
  };

  const toggleHideLastSeen = async () => {
    if (!isSelf || !user || !profile) return;
    const newHide = !profile.hideLastSeen;
    setProfile((prev: any) => ({ ...prev, hideLastSeen: newHide }));
    try {
      await updateDoc(doc(db, 'users', user.uid), { hideLastSeen: newHide });
      toast.success(newHide ? 'Last seen is now hidden' : 'Last seen is now visible');
    } catch {
      setProfile((prev: any) => ({ ...prev, hideLastSeen: !newHide }));
      toast.error('Failed to update setting.');
    }
  };

  const rawPresenceText = formatPresence(profile?.isOnline, profile?.lastSeen, profile?.hideLastSeen);
  const cleanPresenceText = cleanPresenceLabel(rawPresenceText);
  const isProfileOnline = isPresenceOnline(profile);
  const showOnlineBadge = cleanPresenceText === 'Online' && !profile?.hideLastSeen;

  const liveFollowersCount = resolveLiveFollowCount(
    followersUsers !== null ? followersUsers.length : followerIds !== null ? followerIds.length : null,
    profile?.followersCount
  );
  const liveFollowingCount = resolveLiveFollowCount(
    followingUsers !== null ? followingUsers.length : followingIds !== null ? followingIds.length : null,
    profile?.followingCount
  );

  const activeFollowListUsers =
    followListTab === 'followers' ? followersUsers || [] : followingUsers || [];
  const activeFollowListLoading =
    followListTab === 'followers'
      ? (followersListLoading && followersUsers === null) || (followerIds === null && !followersListError)
      : (followingListLoading && followingUsers === null) || (followingIds === null && !followingListError);
  const activeFollowListError =
    followListTab === 'followers' ? followersListError : followingListError;

  const content = (
    <div
      onClick={(e) => e.stopPropagation()}
      className={`w-full ${
        embedded
          ? 'h-full max-w-full bg-background-secondary/40'
          : 'aurora-panel max-w-md rounded-3xl max-h-[90vh] animate-aurora-scale-in'
      } overflow-y-auto flex flex-col relative text-text`}
    >
      {/* Top Header Actions */}
      <div className="flex justify-between items-center px-5 py-4 border-b border-white/[0.08] bg-background-secondary/70 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          {followListTab && (
            <button
              type="button"
              onClick={() => setFollowListTab(null)}
              aria-label="Back to profile"
              className="w-8 h-8 rounded-xl hover:bg-white/[0.08] text-text-secondary hover:text-text flex items-center justify-center transition-colors shrink-0"
            >
              <ArrowLeft size={17} />
            </button>
          )}
          <h3 className="font-display font-bold text-base sm:text-lg text-text truncate">
            {followListTab
              ? followListTab === 'followers'
                ? `Followers (${liveFollowersCount})`
                : `Following (${liveFollowingCount})`
              : isSelf
              ? 'My Profile'
              : `@${profile?.username || 'User'}`}
          </h3>
        </div>
        <div className="flex items-center gap-1.5">
          {followListTab && (
            <button
              type="button"
              onClick={() => handleRetryFollowList(followListTab)}
              aria-label={`Refresh ${followListTab}`}
              className="w-9 h-9 rounded-xl hover:bg-white/[0.08] text-text-secondary hover:text-text flex items-center justify-center transition-colors"
              title="Refresh list"
            >
              <RefreshCw size={16} className={activeFollowListLoading ? 'animate-spin' : ''} />
            </button>
          )}
          {!followListTab && isSelf && onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Open settings"
              className="w-9 h-9 rounded-xl hover:bg-white/[0.08] text-text-secondary hover:text-text flex items-center justify-center transition-colors"
              title="Settings"
            >
              <SettingsIcon size={18} />
            </button>
          )}
          {!followListTab && isSelf && (
            <button
              type="button"
              onClick={() => signOutWithPresence()}
              aria-label="Sign out"
              className="w-9 h-9 rounded-xl hover:bg-red-500/15 text-red-400 flex items-center justify-center transition-colors"
              title="Sign Out"
            >
              <LogOut size={18} />
            </button>
          )}
          {!embedded && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close profile"
              className="w-9 h-9 rounded-xl hover:bg-white/[0.08] text-text-secondary hover:text-text flex items-center justify-center transition-colors"
              title="Close"
            >
              <X size={18} />
            </button>
          )}
        </div>
      </div>

      {followListTab ? (
        /* Followers / Following User List View */
        <div className="p-4 flex-1 overflow-y-auto space-y-2 min-h-[280px]">
          {activeFollowListLoading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-3 text-text-secondary text-xs">
              <div className="animate-spin rounded-full h-7 w-7 border-2 border-primary border-t-transparent" />
              <span>Loading {followListTab}...</span>
            </div>
          ) : activeFollowListError && activeFollowListUsers.length === 0 ? (
            <div className="py-12 px-4 text-center text-text-secondary space-y-3">
              <AlertCircle size={28} className="text-red-400 mx-auto" />
              <p className="text-xs text-red-300">{activeFollowListError}</p>
              <button
                type="button"
                onClick={() => handleRetryFollowList(followListTab)}
                className="px-4 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-text inline-flex items-center gap-1.5 transition-colors"
              >
                <RefreshCw size={13} />
                Retry
              </button>
            </div>
          ) : activeFollowListUsers.length === 0 ? (
            <div className="py-12 px-4 text-center text-text-secondary space-y-2.5">
              <div className="w-12 h-12 rounded-2xl bg-surface border border-white/[0.08] flex items-center justify-center mx-auto text-primary/75">
                <Users size={22} />
              </div>
              <p className="font-display font-semibold text-sm text-text">
                {followListTab === 'followers' ? 'No followers yet' : 'Not following anyone yet'}
              </p>
              <p className="text-xs text-text-secondary/80 max-w-xs mx-auto leading-relaxed">
                {followListTab === 'followers'
                  ? 'When people follow this account, they will appear here.'
                  : 'People this account follows will appear here.'}
              </p>
            </div>
          ) : (
            activeFollowListUsers.map((listedUser) => (
              <div
                key={listedUser.uid}
                className="flex items-center gap-3 p-2.5 rounded-2xl bg-surface/65 hover:bg-surface-elevated border border-white/[0.07] transition-colors"
              >
                <button
                  type="button"
                  onClick={() => {
                    setFollowListTab(null);
                    if (onSelectUser) {
                      onSelectUser(listedUser);
                    } else if (onStartChat && listedUser.uid !== user?.uid) {
                      onStartChat(listedUser);
                    }
                  }}
                  className="flex items-center gap-3 flex-1 min-w-0 text-left"
                >
                  <UserAvatar
                    src={listedUser.photoURL}
                    name={listedUser.name}
                    size="sm"
                    isOnline={isPresenceOnline(listedUser)}
                    ring="subtle"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="font-display font-semibold text-sm text-text truncate">
                      {listedUser.name || 'User'}
                    </p>
                    <p className="text-xs text-text-secondary truncate">
                      @{listedUser.username || 'user'}
                    </p>
                  </div>
                </button>
                {onStartChat && listedUser.uid !== user?.uid && (
                  <button
                    type="button"
                    onClick={() => {
                      setFollowListTab(null);
                      onStartChat(listedUser);
                    }}
                    className="min-h-[34px] px-3 py-1.5 rounded-xl bg-primary/15 hover:bg-primary text-primary hover:text-white text-xs font-display font-semibold transition-colors shrink-0"
                  >
                    Chat
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      ) : loading ? (
        <div className="p-12 flex flex-col items-center justify-center gap-3 text-center">
          <div className="animate-spin rounded-full h-9 w-9 border-2 border-primary border-t-transparent" />
          <p className="text-text-secondary text-sm">Loading profile...</p>
        </div>
      ) : error ? (
        <div className="p-8 flex flex-col items-center justify-center gap-4 text-center">
          <AlertCircle size={40} className="text-red-400" />
          <p className="text-red-300 font-medium text-sm">{error}</p>
          {!embedded && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="mt-1 px-5 py-2.5 bg-white/[0.08] hover:bg-white/[0.14] rounded-xl text-xs font-semibold text-text transition-colors"
            >
              Go Back
            </button>
          )}
        </div>
      ) : (
        <div className="p-6 sm:p-7 flex flex-col items-center flex-1">
          {/* Avatar with Camera Overlay */}
          <div className="relative mb-3">
            {isSelf ? (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
                aria-label="Change profile photo"
                className="relative group rounded-full focus-visible:outline-none"
              >
                <UserAvatar
                  src={profile?.photoURL}
                  name={profile?.name || profile?.username}
                  size="xl"
                  ring="aurora"
                  isOnline={isProfileOnline}
                />
                <div className="absolute inset-0 bg-background/60 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                  <Camera size={24} className="text-white" />
                </div>
              </button>
            ) : (
              <UserAvatar
                src={profile?.photoURL}
                name={profile?.name || profile?.username}
                size="xl"
                ring="aurora"
                isOnline={isProfileOnline}
              />
            )}
            {isSelf && (
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileSelect}
                accept="image/*"
                className="hidden"
                disabled={uploading}
              />
            )}
          </div>

          {/* Name, Username & Presence (Single crisp status dot, no duplicate bullet) */}
          <h2 className="font-display text-xl sm:text-2xl font-bold mt-1 text-center tracking-tight text-text">
            {profile?.name || 'Unnamed User'}
          </h2>
          <p className="text-text-secondary text-sm mt-0.5">@{profile?.username || 'user'}</p>

          {cleanPresenceText && (
            <p
              className={`text-xs mt-1.5 font-medium flex items-center gap-1.5 ${
                showOnlineBadge ? 'text-emerald-400' : 'text-text-secondary'
              }`}
            >
              {showOnlineBadge && (
                <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              )}
              <span>{cleanPresenceText}</span>
            </p>
          )}

          {/* Bio Section */}
          {profile?.bio ? (
            <p className="text-xs sm:text-sm text-text-secondary text-center mt-3.5 max-w-xs leading-relaxed bg-surface/60 border border-white/[0.06] px-4 py-2.5 rounded-2xl">
              {profile.bio}
            </p>
          ) : isSelf ? (
            <button
              type="button"
              onClick={() => setShowEditProfile(true)}
              className="text-xs text-accent hover:text-primary mt-2.5 flex items-center gap-1 font-medium transition-colors"
            >
              <Edit3 size={12} /> Add a bio
            </button>
          ) : null}

          {/* Clickable Stats (Followers / Following) */}
          <div className="grid grid-cols-2 divide-x divide-white/[0.08] mt-5 w-full bg-surface/60 border border-white/[0.08] rounded-2xl overflow-hidden">
            <button
              type="button"
              onClick={() => handleOpenFollowList('followers')}
              aria-label={`View ${liveFollowersCount} followers`}
              className="text-center px-3 py-3.5 hover:bg-white/[0.05] active:bg-white/[0.08] transition-colors cursor-pointer"
            >
              <p className="text-xl sm:text-2xl font-display font-bold text-text tabular-nums">
                {liveFollowersCount}
              </p>
              <p className="text-[11px] text-text-secondary font-medium uppercase tracking-wider mt-0.5">
                Followers
              </p>
            </button>
            <button
              type="button"
              onClick={() => handleOpenFollowList('following')}
              aria-label={`View ${liveFollowingCount} following`}
              className="text-center px-3 py-3.5 hover:bg-white/[0.05] active:bg-white/[0.08] transition-colors cursor-pointer"
            >
              <p className="text-xl sm:text-2xl font-display font-bold text-text tabular-nums">
                {liveFollowingCount}
              </p>
              <p className="text-[11px] text-text-secondary font-medium uppercase tracking-wider mt-0.5">
                Following
              </p>
            </button>
          </div>

          {/* Action Buttons for Other Users */}
          {!isSelf && (
            <div className="w-full mt-5 space-y-3">
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={handleToggleFollow}
                  disabled={followingLoading}
                  className={`flex-1 min-h-[44px] py-2.5 px-4 rounded-xl font-semibold text-sm flex justify-center items-center gap-2 transition-all active:scale-95 ${
                    isFollowing
                      ? 'bg-surface-elevated hover:bg-white/[0.12] text-text border border-white/[0.12]'
                      : 'aurora-btn-primary'
                  }`}
                >
                  {isFollowing ? (
                    <>
                      <UserCheck size={17} />
                      Following
                    </>
                  ) : (
                    <>
                      <UserPlus size={17} />
                      Follow
                    </>
                  )}
                </button>

                {onStartChat && (
                  <button
                    type="button"
                    onClick={() => onStartChat(profile)}
                    className="flex-1 min-h-[44px] py-2.5 px-4 aurora-btn-primary rounded-xl font-semibold text-sm flex justify-center items-center gap-2"
                  >
                    <MessageSquare size={17} />
                    Message
                  </button>
                )}
              </div>

              <div className="flex gap-2 pt-3 border-t border-white/[0.08]">
                <button
                  type="button"
                  onClick={handleToggleBlock}
                  disabled={blockLoading}
                  className={`flex-1 min-h-[40px] py-2 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                    isBlocked
                      ? 'bg-red-500/15 text-red-400 border-red-500/35'
                      : 'border-white/[0.08] bg-surface/40 hover:border-red-400/40 text-text-secondary hover:text-red-400'
                  }`}
                >
                  <Ban size={14} />
                  {isBlocked ? 'Unblock User' : 'Block User'}
                </button>

                <button
                  type="button"
                  onClick={() => setShowReportModal(true)}
                  className="flex-1 min-h-[40px] py-2 px-3 rounded-xl border border-white/[0.08] bg-surface/40 hover:border-amber-400/40 text-text-secondary hover:text-amber-400 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                >
                  <AlertTriangle size={14} />
                  Report User
                </button>
              </div>
            </div>
          )}

          {/* Own Profile: Edit Profile & Accessible Privacy Switches */}
          {isSelf && (
            <div className="w-full mt-5 space-y-3">
              <button
                type="button"
                onClick={() => setShowEditProfile(true)}
                className="w-full min-h-[44px] py-2.5 px-4 aurora-btn-primary rounded-xl text-sm font-semibold flex items-center justify-center gap-2"
              >
                <Edit3 size={16} />
                Edit Profile
              </button>

              {/* Privacy: Private Account Switch */}
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(profile?.isPrivate)}
                aria-label="Private Account"
                aria-describedby="private-account-desc"
                onClick={togglePrivacy}
                className="w-full p-3.5 bg-surface/60 hover:bg-surface-elevated/80 rounded-2xl border border-white/[0.07] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-primary/15 border border-primary/25 text-primary flex items-center justify-center shrink-0">
                    {profile?.isPrivate ? <Lock size={16} /> : <Globe size={16} />}
                  </div>
                  <div className="min-w-0">
                    <p className="font-semibold text-xs text-text">Private Account</p>
                    <p id="private-account-desc" className="text-[11px] text-text-secondary">
                      Only followers can see profile info.
                    </p>
                  </div>
                </div>
                <span
                  aria-hidden="true"
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                    profile?.isPrivate ? 'bg-primary' : 'bg-white/15'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
                      profile?.isPrivate ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </span>
              </button>

              {/* Privacy: Hide Last Seen Switch */}
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(profile?.hideLastSeen)}
                aria-label="Hide Last Seen"
                aria-describedby="hide-last-seen-desc"
                onClick={toggleHideLastSeen}
                className="w-full p-3.5 bg-surface/60 hover:bg-surface-elevated/80 rounded-2xl border border-white/[0.07] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-secondary/15 border border-secondary/25 text-secondary flex items-center justify-center shrink-0">
                    {profile?.hideLastSeen ? <EyeOff size={16} /> : <Eye size={16} />}
                  </div>
                  <div className="min-w-0">
                    <p className="font-semibold text-xs text-text">Hide Last Seen</p>
                    <p id="hide-last-seen-desc" className="text-[11px] text-text-secondary">
                      Hide when you were last active.
                    </p>
                  </div>
                </div>
                <span
                  aria-hidden="true"
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                    profile?.hideLastSeen ? 'bg-primary' : 'bg-white/15'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
                      profile?.hideLastSeen ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </span>
              </button>

              {onOpenSettings && (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="w-full min-h-[44px] py-2.5 px-4 bg-surface/60 hover:bg-surface-elevated rounded-xl border border-white/[0.08] text-xs font-semibold flex items-center justify-center gap-2 transition-colors text-text-secondary hover:text-text"
                >
                  <SettingsIcon size={15} className="text-primary" />
                  Themes & Connect QR Code
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {showEditProfile && (
        <EditProfileModal
          profile={profile}
          onClose={() => setShowEditProfile(false)}
          onUpdated={(updated) => setProfile((prev: any) => ({ ...prev, ...updated }))}
        />
      )}

      {showReportModal && (
        <ReportUserModal
          targetUser={profile}
          onClose={() => setShowReportModal(false)}
        />
      )}

      {cropImageSrc && (
        <AvatarCropModal
          imageSrc={cropImageSrc}
          onClose={() => setCropImageSrc(null)}
          onSave={handleSaveCroppedPhoto}
        />
      )}
    </div>
  );

  if (embedded) {
    return content;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isSelf ? 'My Profile' : `${profile?.name || 'User'} Profile`}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#050814]/80 backdrop-blur-lg"
    >
      {content}
    </div>
  );
}

