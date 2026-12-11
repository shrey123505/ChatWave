import { useState, useEffect } from 'react';
import { doc, updateDoc, collection, query, where, getDocs } from 'firebase/firestore';
import { updateProfile } from 'firebase/auth';
import { db, auth } from '../../lib/firebase';
import { useAuthStore } from '../../store/useAuthStore';
import { mergeProfileUpdate } from '../../utils/chatHelpers';
import { X, User, AtSign, FileText, Calendar, Save } from 'lucide-react';
import toast from 'react-hot-toast';

export default function EditProfileModal({
  profile,
  onClose,
  onUpdated
}: {
  profile: any;
  onClose: () => void;
  onUpdated: (updatedData: any) => void;
}) {
  const { user, userProfile, setUserProfile } = useAuthStore();
  const effectiveProfile = profile || userProfile;
  const [name, setName] = useState(effectiveProfile?.name || '');
  const [username, setUsername] = useState(effectiveProfile?.username || '');
  const [bio, setBio] = useState(effectiveProfile?.bio || '');
  const [age, setAge] = useState(effectiveProfile?.age ?? '');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [loading, onClose]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetUid = effectiveProfile?.uid || user?.uid;
    if (!user || !targetUid || user.uid !== targetUid) {
      toast.error('You can only edit your own profile.');
      return;
    }

    const trimmedName = name.trim();
    const cleanUsername = username.trim().replace(/[^a-zA-Z0-9_.]/g, '').toLowerCase();

    if (!trimmedName) {
      toast.error('Name cannot be empty.');
      return;
    }

    if (!cleanUsername || cleanUsername.length < 3) {
      toast.error('Username must be at least 3 alphanumeric characters.');
      return;
    }

    setLoading(true);
    const toastId = toast.loading('Saving profile changes...');

    try {
      const currentSavedUsername = (effectiveProfile?.username || '').toLowerCase();
      if (cleanUsername !== currentSavedUsername) {
        const q = query(collection(db, 'users'), where('username', '==', cleanUsername));
        const snap = await getDocs(q);
        const takenByOther = snap.docs.some((d) => d.id !== user.uid);
        if (takenByOther) {
          toast.error(`@${cleanUsername} is already taken. Please pick another username.`, {
            id: toastId
          });
          setLoading(false);
          return;
        }
      }

      const updatedFields = {
        name: trimmedName,
        username: cleanUsername,
        bio: bio.trim().slice(0, 150),
        age: age !== '' && age !== null && age !== undefined ? Number(age) || age : ''
      };

      await updateDoc(doc(db, 'users', user.uid), updatedFields);

      if (auth.currentUser) {
        await updateProfile(auth.currentUser, { displayName: trimmedName }).catch(() => {});
      }

      // Preserve all existing fields (photoURL, followersCount, followingCount, role, etc.)
      // and NEVER spread auth.currentUser into Zustand's `user`.
      setUserProfile(
        mergeProfileUpdate(userProfile || effectiveProfile, {
          uid: user.uid,
          ...updatedFields
        })
      );

      toast.success('Profile updated!', { id: toastId });
      onUpdated(updatedFields);
      onClose();
    } catch (err: any) {
      console.error('Error updating profile:', err);
      toast.error('Failed to update: ' + (err?.message || 'Permission error'), { id: toastId });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Edit Profile"
      onClick={(e) => {
        e.stopPropagation();
        if (!loading) onClose();
      }}
      className="fixed inset-0 z-[70] bg-[#050814]/85 backdrop-blur-lg flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="aurora-panel w-full max-w-md rounded-3xl overflow-hidden flex flex-col relative text-text animate-aurora-scale-in"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/[0.08] flex justify-between items-center bg-background-secondary/70">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-primary/15 border border-primary/25 text-primary flex items-center justify-center">
              <User size={16} />
            </div>
            <h2 className="font-display text-base font-bold text-text">Edit Profile</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            aria-label="Close edit profile"
            className="w-9 h-9 rounded-xl hover:bg-white/[0.08] text-text-secondary hover:text-text flex items-center justify-center transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label
              htmlFor="edit-profile-name"
              className="block text-xs font-semibold text-text-secondary mb-1.5"
            >
              Full Name
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-text-secondary">
                <User size={16} />
              </div>
              <input
                id="edit-profile-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                maxLength={40}
                placeholder="Your display name"
                className="aurora-input w-full pl-10 pr-4 py-2.5 text-sm"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="edit-profile-username"
              className="block text-xs font-semibold text-text-secondary mb-1.5"
            >
              Unique Username
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-text-secondary">
                <AtSign size={16} />
              </div>
              <input
                id="edit-profile-username"
                type="text"
                value={username}
                onChange={(e) =>
                  setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_.]/g, ''))
                }
                required
                maxLength={30}
                placeholder="username"
                className="aurora-input w-full pl-10 pr-4 py-2.5 text-sm"
              />
            </div>
          </div>

          <div>
            <div className="flex justify-between items-center mb-1.5">
              <label
                htmlFor="edit-profile-bio"
                className="text-xs font-semibold text-text-secondary"
              >
                Bio
              </label>
              <span className="text-[11px] font-mono tabular-nums text-text-secondary/75">
                {bio.length}/150
              </span>
            </div>
            <div className="relative">
              <div className="absolute top-3 left-3.5 pointer-events-none text-text-secondary">
                <FileText size={16} />
              </div>
              <textarea
                id="edit-profile-bio"
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                maxLength={150}
                rows={3}
                placeholder="Write a short bio about yourself..."
                className="aurora-input w-full pl-10 pr-4 py-2.5 text-sm resize-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="edit-profile-age"
              className="block text-xs font-semibold text-text-secondary mb-1.5"
            >
              Age
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-text-secondary">
                <Calendar size={16} />
              </div>
              <input
                id="edit-profile-age"
                type="number"
                value={age}
                onChange={(e) => setAge(e.target.value)}
                min={10}
                max={120}
                placeholder="Your age"
                className="aurora-input w-full pl-10 pr-4 py-2.5 text-sm tabular-nums"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="aurora-btn-primary w-full mt-2 min-h-[44px] py-3 rounded-xl font-semibold flex items-center justify-center gap-2 text-sm disabled:opacity-50"
          >
            <Save size={17} />
            Save Changes
          </button>
        </form>
      </div>
    </div>
  );
}
