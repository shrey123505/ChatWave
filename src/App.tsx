import { useEffect, useRef, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { onAuthStateChanged, getRedirectResult } from 'firebase/auth';
import type { User as FirebaseAuthUser } from 'firebase/auth';
import {
  doc,
  runTransaction,
  collection,
  query,
  where,
  getDocs,
  onSnapshot,
} from 'firebase/firestore';
import { auth, db } from './lib/firebase';
import { useAuthStore } from './store/useAuthStore';
import { signOutWithPresence } from './hooks/usePresence';
import { useMobileViewport } from './hooks/useMobileViewport';
import { shouldCreateMissingProfile } from './utils/chatHelpers';
import AuthScreen from './components/auth/AuthScreen';
import ChatLayout from './components/chat/ChatLayout';
import ChatWaveLogo from './components/ui/ChatWaveLogo';
import { ShieldAlert, LogOut } from 'lucide-react';

async function ensureUserProfile(firebaseUser: FirebaseAuthUser) {
  if (!firebaseUser?.uid) return;
  const userRef = doc(db, 'users', firebaseUser.uid);

  // Authoritative server check via transaction (never uses local Listen/cache stream)
  let serverDocExists = true;
  let serverFetchSucceeded = false;

  try {
    serverDocExists = await runTransaction(db, async (tx) => {
      const snap = await tx.get(userRef);
      return snap.exists();
    });
    serverFetchSucceeded = true;
  } catch (err) {
    // Offline or transient read failure: NEVER overwrite or create a replacement profile.
    console.warn('Skipping profile bootstrap because server transaction check failed:', err);
    return;
  }

  if (!shouldCreateMissingProfile(serverDocExists, serverFetchSucceeded)) {
    return;
  }

  const baseUsername =
    (firebaseUser.email || firebaseUser.displayName || 'user')
      .split('@')[0]
      .replace(/[^a-zA-Z0-9_.]/g, '')
      .toLowerCase() || 'user';

  let candidate = baseUsername.length >= 3 ? baseUsername : `${baseUsername}123`;
  let isUnique = false;

  for (let i = 0; i < 10; i++) {
    const q = query(collection(db, 'users'), where('username', '==', candidate));
    const snapshot = await getDocs(q);
    if (snapshot.empty) {
      isUnique = true;
      break;
    }
    candidate = `${baseUsername}_${Math.floor(Math.random() * 1000)}`;
  }

  if (!isUnique) {
    candidate = `${baseUsername}_${Date.now()}`;
  }

  // Atomic create-only transaction: server guarantees an existing profile can NEVER be overwritten
  await runTransaction(db, async (tx) => {
    const existingSnap = await tx.get(userRef);
    if (existingSnap.exists()) {
      return;
    }
    tx.set(userRef, {
      uid: firebaseUser.uid,
      name: firebaseUser.displayName || 'Anonymous',
      username: candidate,
      photoURL: firebaseUser.photoURL || '',
      bio: "Hey there! I'm using ChatWave.",
      isPrivate: false,
      hideLastSeen: false,
      isOnline: true,
      lastSeen: new Date().toISOString(),
      followersCount: 0,
      followingCount: 0,
      createdAt: new Date().toISOString(),
    });
  });
}

function App() {
  useMobileViewport();
  const { user, userProfile, loading, isRegistering, setUser, setUserProfile } = useAuthStore();
  const [loadedProfileUid, setLoadedProfileUid] = useState<string | null>(null);
  const latestUserRef = useRef<FirebaseAuthUser | null>(null);
  latestUserRef.current = user;
  const userUid = user?.uid || null;

  useEffect(() => {
    const handleRedirectResult = async () => {
      try {
        await getRedirectResult(auth);
      } catch (error) {
        console.error('Error from redirect result:', error);
      }
    };

    handleRedirectResult();

    const authUnsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
    });

    return () => {
      authUnsub();
    };
  }, [setUser]);

  useEffect(() => {
    if (!userUid) {
      setUserProfile(null);
      setLoadedProfileUid(null);
      return;
    }

    // Wait while AuthScreen finishes authenticated username verification & profile creation
    if (isRegistering) {
      return;
    }

    let cancelled = false;
    let profileUnsub: (() => void) | null = null;

    const attachProfile = async () => {
      const currentFirebaseUser = auth.currentUser || latestUserRef.current;
      if (currentFirebaseUser && currentFirebaseUser.uid === userUid) {
        try {
          await ensureUserProfile(currentFirebaseUser);
        } catch (err) {
          console.error('Error ensuring user profile:', err);
        }
      }
      if (cancelled) return;

      profileUnsub = onSnapshot(
        doc(db, 'users', userUid),
        (snap) => {
          if (snap.exists()) {
            setUserProfile({ uid: snap.id, ...snap.data() });
          }
          setLoadedProfileUid(userUid);
        },
        (err) => {
          console.error('Profile subscription error:', err);
          setLoadedProfileUid(userUid);
        },
      );
    };

    attachProfile();

    return () => {
      cancelled = true;
      if (profileUnsub) profileUnsub();
    };
  }, [userUid, isRegistering, setUserProfile]);

  const isAuthenticatedReady = Boolean(user && !isRegistering);
  const isProfileLoading = Boolean(userUid && loadedProfileUid !== userUid);

  if (loading || (isAuthenticatedReady && isProfileLoading)) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-5 bg-background text-text">
        <ChatWaveLogo size="lg" />
        <div className="flex items-center gap-2.5 text-sm text-text-secondary">
          <div
            className="h-4 w-4 rounded-full border-2 border-primary/30 border-t-primary animate-spin"
            role="status"
            aria-label="Loading ChatWave"
          />
          <span>Connecting to ChatWave...</span>
        </div>
      </div>
    );
  }

  // Account Suspension / Ban Screen Guard
  if (isAuthenticatedReady && userProfile?.isBanned) {
    return (
      <div className="h-full w-full flex items-center justify-center p-4 bg-background text-text overflow-y-auto">
        <div className="aurora-panel max-w-md w-full p-8 rounded-3xl border border-red-500/25 text-center space-y-5 animate-aurora-in">
          <div className="w-16 h-16 rounded-2xl bg-red-500/15 border border-red-500/25 text-red-400 flex items-center justify-center mx-auto">
            <ShieldAlert size={32} />
          </div>
          <div className="space-y-2">
            <h2 className="text-2xl font-display font-bold text-text">Account Suspended</h2>
            <p className="text-text-secondary text-sm leading-relaxed">
              Your ChatWave account has been suspended by the platform administrator for violating community guidelines.
            </p>
          </div>
          <button
            type="button"
            onClick={() => signOutWithPresence()}
            className="w-full min-h-[44px] py-3 px-4 rounded-xl bg-red-500/15 hover:bg-red-500/25 text-red-300 font-display font-semibold text-sm border border-red-500/30 transition-colors flex items-center justify-center gap-2"
          >
            <LogOut size={16} />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={isAuthenticatedReady ? <ChatLayout /> : <AuthScreen />} />
        <Route path="/login" element={isAuthenticatedReady ? <Navigate to="/" replace /> : <AuthScreen />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
