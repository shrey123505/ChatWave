import { useState, useEffect, useRef } from 'react';
import {
  doc,
  getDoc,
  updateDoc,
  setDoc,
  deleteDoc,
  increment,
  addDoc,
  collection
} from 'firebase/firestore';
import { db, auth } from '../../lib/firebase';
import {
  X,
  Camera,
  Lock,
  Globe,
  MessageSquare,
  AlertCircle,
  UserPlus,
  UserCheck,
  Settings as SettingsIcon,
  LogOut,
  Edit3,
  Ban,
  AlertTriangle,
  Eye,
  EyeOff
} from 'lucide-react';
import { useAuthStore } from '../../store/useAuthStore';
import { formatPresence } from '../../hooks/usePresence';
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
  onOpenSettings,
  embedded = false
}: {
  initialProfile?: any;
  targetUid?: string;
  onClose?: () => void;
  onStartChat?: (user: any) => void;
  onOpenSettings?: () => void;
  embedded?: boolean;
}) {
  const { user, setUser, userProfile, setUserProfile } = useAuthStore();
  const [profile, setProfile] = useState<any>(initialProfile || null);
  const [loading, setLoading] = useState(!initialProfile);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const [cropImageSrc, setCropImageSrc] = useState<string | null>(null);

  const [isFollowing, setIsFollowing] = useState(false);
  const [followingLoading, setFollowingLoading] = useState(false);
  const [isBlocked, setIsBlocked] = useState(false);
  const [blockLoading, setBlockLoading] = useState(false);

  const [showEditProfile, setShowEditProfile] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const resolvedUid = targetUid || initialProfile?.uid || user?.uid;
  const isSelf = !targetUid || (user && resolvedUid === user.uid);

  useEffect(() => {
    if (initialProfile && initialProfile.name) {
      setProfile(initialProfile);
      setLoading(false);
    }

    if (!resolvedUid) {
      setLoading(false);
      setError('No user ID provided.');
      return;
    }

    let isMounted = true;
    const fetchProfileData = async () => {
      try {
        const d = await getDoc(doc(db, 'users', resolvedUid));
        if (d.exists() && isMounted) {
          setProfile({ uid: d.id, ...d.data() });
          setError(null);
        } else if (isMounted && !initialProfile) {
          setError('User profile not found.');
        }

        if (!isSelf && user?.uid && isMounted) {
          const followDoc = await getDoc(doc(db, 'users', resolvedUid, 'followers', user.uid));
          if (isMounted) setIsFollowing(followDoc.exists());

          const blockDoc = await getDoc(doc(db, 'users', user.uid, 'blockedUsers', resolvedUid));
          if (isMounted) setIsBlocked(blockDoc.exists());
        }
      } catch (err: any) {
        console.error('Error fetching profile:', err);
        if (isMounted && !initialProfile) {
          setError('Could not load profile: ' + (err?.message || 'Permission issue'));
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    fetchProfileData();
    return () => {
      isMounted = false;
    };
  }, [resolvedUid, initialProfile, isSelf, user?.uid]);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!isSelf) return;
    const file = e.target.files?.[0];
    if (!file) return;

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

      setUser({ ...user, photoURL: croppedBase64 } as any);
      setUserProfile({ ...userProfile, photoURL: croppedBase64 });

      setProfile((prev: any) => ({ ...prev, photoURL: croppedBase64 }));
      toast.success('Profile picture updated!', { id: toastId });
    } catch (err: any) {
      console.error('Failed to save profile picture:', err);
      toast.error('Failed to update picture: ' + err.message, { id: toastId });
    } finally {
      setUploading(false);
    }
  };

  const handleToggleFollow = async () => {
    if (!user || !resolvedUid || isSelf || followingLoading) return;
    setFollowingLoading(true);

    const newFollowingState = !isFollowing;
    setIsFollowing(newFollowingState);
    setProfile((prev: any) => ({
      ...prev,
      followersCount: Math.max(0, (prev?.followersCount || 0) + (newFollowingState ? 1 : -1))
    }));

    try {
      const followerRef = doc(db, 'users', resolvedUid, 'followers', user.uid);
      const followingRef = doc(db, 'users', user.uid, 'following', resolvedUid);

      if (newFollowingState) {
        await setDoc(followerRef, { followedAt: new Date().toISOString() });
        await setDoc(followingRef, { followedAt: new Date().toISOString() });
        await updateDoc(doc(db, 'users', resolvedUid), { followersCount: increment(1) });
        await updateDoc(doc(db, 'users', user.uid), { followingCount: increment(1) });

        await addDoc(collection(db, 'users', resolvedUid, 'inbox'), {
          type: 'follow',
          senderId: user.uid,
          senderName: userProfile?.name || user.displayName || user.email || 'Someone',
          senderPhotoURL: userProfile?.photoURL || user.photoURL || '',
          text: 'Started following you',
          timestamp: Date.now()
        }).catch(() => {});

        toast.success(`Followed @${profile?.username || 'user'}`);
      } else {
        await deleteDoc(followerRef);
        await deleteDoc(followingRef);
        await updateDoc(doc(db, 'users', resolvedUid), { followersCount: increment(-1) });
        await updateDoc(doc(db, 'users', user.uid), { followingCount: increment(-1) });
        toast(`Unfollowed @${profile?.username || 'user'}`);
      }
    } catch (err: any) {
      console.error('Follow action failed:', err);
      setIsFollowing(!newFollowingState);
      setProfile((prev: any) => ({
        ...prev,
        followersCount: Math.max(0, (prev?.followersCount || 0) + (!newFollowingState ? 1 : -1))
      }));
      toast.error('Failed to update follow status: ' + err.message);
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

  const presenceText = formatPresence(profile?.isOnline, profile?.lastSeen, profile?.hideLastSeen);

  const content = (
    <div
      className={`w-full ${
        embedded
          ? 'h-full max-w-full bg-background-secondary/40'
          : 'aurora-panel max-w-md rounded-3xl max-h-[90vh] animate-aurora-scale-in'
      } overflow-y-auto flex flex-col relative text-text`}
    >
      {/* Top Header Actions */}
      <div className="flex justify-between items-center px-5 py-4 border-b border-white/[0.08] bg-background-secondary/70 shrink-0">
        <h3 className="font-display font-bold text-base sm:text-lg text-text truncate">
          {isSelf ? 'My Profile' : `@${profile?.username || 'User'}`}
        </h3>
        <div className="flex items-center gap-1.5">
          {isSelf && onOpenSettings && (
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
          {isSelf && (
            <button
              type="button"
              onClick={() => auth.signOut()}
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

      {loading ? (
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
                  isOnline={Boolean(profile?.isOnline)}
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
                isOnline={Boolean(profile?.isOnline)}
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

          {/* Name, Username & Presence */}
          <h2 className="font-display text-xl sm:text-2xl font-bold mt-1 text-center tracking-tight text-text">
            {profile?.name || 'Unnamed User'}
          </h2>
          <p className="text-text-secondary text-sm mt-0.5">@{profile?.username || 'user'}</p>

          {presenceText && (
            <p
              className={`text-xs mt-1.5 font-medium flex items-center gap-1.5 ${
                profile?.isOnline ? 'text-emerald-400' : 'text-text-secondary'
              }`}
            >
              {profile?.isOnline && <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />}
              <span>{presenceText}</span>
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

          {/* Stats (Followers / Following) */}
          <div className="grid grid-cols-2 divide-x divide-white/[0.08] mt-5 w-full bg-surface/60 border border-white/[0.08] py-3.5 rounded-2xl">
            <div className="text-center px-3">
              <p className="text-xl sm:text-2xl font-display font-bold text-text tabular-nums">
                {profile?.followersCount || 0}
              </p>
              <p className="text-[11px] text-text-secondary font-medium uppercase tracking-wider mt-0.5">
                Followers
              </p>
            </div>
            <div className="text-center px-3">
              <p className="text-xl sm:text-2xl font-display font-bold text-text tabular-nums">
                {profile?.followingCount || 0}
              </p>
              <p className="text-[11px] text-text-secondary font-medium uppercase tracking-wider mt-0.5">
                Following
              </p>
            </div>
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

          {/* Own Profile: Edit Profile & Privacy Settings */}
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

              {/* Privacy: Private Account Toggle */}
              <div className="p-3.5 bg-surface/60 rounded-2xl border border-white/[0.07] flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-primary/15 border border-primary/25 text-primary flex items-center justify-center shrink-0">
                    {profile?.isPrivate ? <Lock size={16} /> : <Globe size={16} />}
                  </div>
                  <div className="min-w-0">
                    <p className="font-semibold text-xs text-text">Private Account</p>
                    <p className="text-[11px] text-text-secondary">
                      Only followers can see profile info.
                    </p>
                  </div>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    aria-label="Private Account"
                    checked={profile?.isPrivate || false}
                    onChange={togglePrivacy}
                    className="sr-only peer"
                  />
                  <div className="w-10 h-5.5 bg-white/15 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[3px] after:left-[3px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-primary" />
                </label>
              </div>

              {/* Privacy: Hide Last Seen Toggle */}
              <div className="p-3.5 bg-surface/60 rounded-2xl border border-white/[0.07] flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-secondary/15 border border-secondary/25 text-secondary flex items-center justify-center shrink-0">
                    {profile?.hideLastSeen ? <EyeOff size={16} /> : <Eye size={16} />}
                  </div>
                  <div className="min-w-0">
                    <p className="font-semibold text-xs text-text">Hide Last Seen</p>
                    <p className="text-[11px] text-text-secondary">
                      Hide when you were last active.
                    </p>
                  </div>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    aria-label="Hide Last Seen"
                    checked={profile?.hideLastSeen || false}
                    onChange={toggleHideLastSeen}
                    className="sr-only peer"
                  />
                  <div className="w-10 h-5.5 bg-white/15 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[3px] after:left-[3px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-primary" />
                </label>
              </div>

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
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#050814]/80 backdrop-blur-lg"
    >
      {content}
    </div>
  );
}
