import { useState } from 'react';
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  deleteUser,
  signOut,
  signInWithRedirect,
  signInWithPopup,
} from 'firebase/auth';
import { doc, setDoc, collection, query, where, getDocs } from 'firebase/firestore';
import { auth, db, googleProvider } from '../../lib/firebase';
import { useAuthStore } from '../../store/useAuthStore';
import { sanitizeUsername } from '../../utils/chatHelpers';
import { Lock, User, AtSign, Eye, EyeOff, CheckCheck, ShieldCheck, Video, Sparkles } from 'lucide-react';
import ChatWaveLogo from '../ui/ChatWaveLogo';

export default function AuthScreen() {
  const { setIsRegistering, setUserProfile } = useAuthStore();
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSwitchMode = (nextIsLogin: boolean) => {
    if (nextIsLogin === isLogin) return;
    setIsLogin(nextIsLogin);
    setName('');
    setEmail('');
    setPassword('');
    setShowPassword(false);
    setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const cleanInput = email.trim().toLowerCase().replace(/^@/, '');
      const chosenUsername = sanitizeUsername(cleanInput);
      const authEmail = cleanInput.includes('@')
        ? cleanInput
        : `${chosenUsername}@chatwave.app`;

      if (isLogin) {
        if (!cleanInput) {
          setError('Please enter your username or email.');
          return;
        }
        await signInWithEmailAndPassword(auth, authEmail, password);
      } else {
        const trimmedName = name.trim();
        if (!trimmedName) {
          setError('Please enter your full name.');
          return;
        }
        if (chosenUsername.length < 3) {
          setError('Username must be at least 3 characters (letters, numbers, _ or .).');
          return;
        }
        if (password.length < 6) {
          setError('Password must be at least 6 characters.');
          return;
        }

        // Hold App.tsx profile bootstrap until username check & profile creation finish
        setIsRegistering(true);
        let createdUser: any = null;

        try {
          // 1. Authenticate FIRST so Firestore security rules (request.auth != null) permit queries & writes.
          // Firebase Auth itself also guarantees uniqueness of authEmail (chosenUsername@chatwave.app).
          const res = await createUserWithEmailAndPassword(auth, authEmail, password);
          createdUser = res.user;

          // 2. Now authenticated, verify no existing Google/other user already claimed this @username
          const q = query(collection(db, 'users'), where('username', '==', chosenUsername));
          const snap = await getDocs(q);
          const takenByOther = snap.docs.some((d) => d.id !== res.user.uid);
          if (takenByOther) {
            try {
              await deleteUser(res.user);
            } catch {
              await signOut(auth).catch(() => {});
            }
            setError(`@${chosenUsername} is already taken. Please choose another.`);
            return;
          }

          // 3. Persist displayName and Firestore user profile while authenticated
          await updateProfile(res.user, { displayName: trimmedName });
          const newProfile = {
            uid: res.user.uid,
            name: trimmedName,
            username: chosenUsername,
            photoURL: '',
            bio: "Hey there! I'm using ChatWave.",
            isPrivate: false,
            hideLastSeen: false,
            isOnline: true,
            lastSeen: new Date().toISOString(),
            followersCount: 0,
            followingCount: 0,
            createdAt: new Date().toISOString(),
          };
          await setDoc(doc(db, 'users', res.user.uid), newProfile);
          setUserProfile(newProfile);
        } catch (regErr) {
          // If Firestore write/query failed after Auth creation, roll back cleanly
          if (createdUser) {
            try {
              await deleteUser(createdUser);
            } catch {
              await signOut(auth).catch(() => {});
            }
          }
          throw regErr;
        } finally {
          setIsRegistering(false);
        }
      }
    } catch (err: any) {
      if (
        err.code === 'auth/user-not-found' ||
        err.code === 'auth/wrong-password' ||
        err.code === 'auth/invalid-credential'
      ) {
        setError('Invalid username or password.');
      } else if (err.code === 'auth/email-already-in-use') {
        const takenName = sanitizeUsername(email);
        setError(
          takenName
            ? `@${takenName} is already taken. Please choose another.`
            : 'This username is already taken. Please choose another.',
        );
      } else if (err.code === 'auth/weak-password') {
        setError('Password must be at least 6 characters.');
      } else if (err.code === 'auth/invalid-email') {
        setError('Please enter a valid username (letters, numbers, _ or .) or email.');
      } else {
        setError(err.message || 'Authentication failed. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  // Preserved existing Google Authentication flow (signInWithPopup + signInWithRedirect fallback)
  const handleGoogleSignIn = async () => {
    setError('');
    setLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: any) {
      console.warn('Popup sign-in encountered an issue, trying redirect fallback:', err);
      if (
        err.code === 'auth/popup-blocked' ||
        err.code === 'auth/operation-not-supported-in-this-environment'
      ) {
        try {
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (redirectErr: any) {
          setError(redirectErr.message);
        }
      } else if (err.code !== 'auth/popup-closed-by-user') {
        setError(err.message);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="h-full w-full overflow-y-auto bg-background text-text relative">
      {/* Subtle Midnight Aurora Ambient Backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        <div
          className="absolute -top-40 -left-32 w-[540px] h-[540px] rounded-full blur-[120px] opacity-55"
          style={{ background: 'radial-gradient(circle, rgba(121,87,255,0.38) 0%, transparent 70%)' }}
        />
        <div
          className="absolute -bottom-44 -right-24 w-[520px] h-[520px] rounded-full blur-[120px] opacity-50"
          style={{ background: 'radial-gradient(circle, rgba(50,139,255,0.32) 0%, transparent 70%)' }}
        />
        <div
          className="absolute top-1/3 left-1/2 -translate-x-1/2 w-[640px] h-[220px] rounded-full blur-[110px] opacity-25"
          style={{ background: 'linear-gradient(90deg, rgba(64,217,255,0.28), rgba(121,87,255,0.28))' }}
        />
      </div>

      <div className="relative z-10 min-h-full max-w-6xl mx-auto px-5 sm:px-8 py-8 lg:py-12 flex flex-col justify-center">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 xl:gap-14 items-center">
          {/* Left Column: Desktop Brand Showcase */}
          <section className="hidden lg:flex lg:col-span-6 xl:col-span-7 flex-col space-y-8 pr-4">
            <div className="space-y-5">
              <ChatWaveLogo size="lg" />
              <h1 className="font-display text-4xl xl:text-[2.85rem] font-extrabold tracking-tight leading-[1.12] text-text max-w-xl">
                Connect, chat, and call in a quieter dark space.
              </h1>
              <p className="text-[15px] text-text-secondary leading-relaxed max-w-lg">
                Real-time messaging, ephemeral 24-hour stories, voice notes, and peer-to-peer HD video calls built to feel effortless on desktop and mobile.
              </p>
            </div>

            {/* Ambient Interface Preview Card (Illustrative) */}
            <div
              aria-hidden="true"
              className="rounded-3xl bg-background-secondary/80 border border-white/[0.08] p-5 shadow-panel max-w-lg space-y-4 backdrop-blur-xl"
            >
              {/* Preview Contact Header */}
              <div className="flex items-center justify-between pb-3.5 border-b border-white/[0.07]">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full p-[2px] aurora-story-ring">
                    <div className="w-full h-full rounded-full bg-surface-elevated flex items-center justify-center font-display font-bold text-sm text-text">
                      M
                    </div>
                  </div>
                  <div>
                    <p className="font-display font-semibold text-sm text-text leading-tight">
                      Midnight Aurora Workspace
                    </p>
                    <p className="text-xs text-emerald-400 mt-0.5">Real-time sync ready</p>
                  </div>
                </div>
                <div className="flex items-center gap-2 text-text-secondary">
                  <span className="w-8 h-8 rounded-full bg-white/[0.05] border border-white/[0.06] flex items-center justify-center">
                    <Video size={14} className="text-accent" />
                  </span>
                </div>
              </div>

              {/* Preview Conversation Bubbles */}
              <div className="space-y-3 text-sm">
                <div className="flex justify-start">
                  <div className="aurora-bubble-in rounded-2xl rounded-bl-md px-4 py-2.5 max-w-[82%]">
                    <p className="text-text leading-relaxed">
                      Hey! Ready to sync on the release tonight?
                    </p>
                    <p className="text-[10px] font-mono tabular-nums text-text-secondary mt-1 text-right">
                      10:12 PM
                    </p>
                  </div>
                </div>

                <div className="flex justify-end">
                  <div className="aurora-bubble-out rounded-2xl rounded-br-md px-4 py-2.5 max-w-[84%] shadow-aurora-sm">
                    <p className="text-white leading-relaxed">
                      Just wrapped it up. Starting an HD call in a minute.
                    </p>
                    <div className="flex items-center justify-end gap-1 text-[10px] font-mono tabular-nums text-white/85 mt-1">
                      <span>10:13 PM</span>
                      <CheckCheck size={13} className="text-[#A6F0FF]" />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Clean Unboxed Feature Metadata */}
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-text-secondary">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck size={14} className="text-emerald-400 shrink-0" />
                Private accounts &amp; controls
              </span>
              <span aria-hidden="true" className="text-white/20">·</span>
              <span className="inline-flex items-center gap-1.5">
                <Video size={14} className="text-secondary shrink-0" />
                Peer-to-peer HD calls
              </span>
              <span aria-hidden="true" className="text-white/20">·</span>
              <span className="inline-flex items-center gap-1.5">
                <Sparkles size={14} className="text-accent shrink-0" />
                24-hour stories
              </span>
            </div>
          </section>

          {/* Right Column: Authentication Card */}
          <section className="lg:col-span-6 xl:col-span-5 w-full max-w-md mx-auto">
            {/* Mobile Brand Header */}
            <div className="lg:hidden text-center mb-6 space-y-2">
              <div className="flex justify-center">
                <ChatWaveLogo size="lg" />
              </div>
              <p className="text-sm text-text-secondary">
                Real-time messaging, stories &amp; HD video calls
              </p>
            </div>

            <div className="aurora-panel rounded-3xl p-6 sm:p-8 border border-white/[0.09] animate-aurora-in">
              <div className="mb-6">
                <h2 className="font-display text-2xl font-bold text-text tracking-tight">
                  {isLogin ? 'Welcome back' : 'Create your account'}
                </h2>
                <p className="text-sm text-text-secondary mt-1">
                  {isLogin
                    ? 'Sign in to continue your conversations on ChatWave.'
                    : 'Join ChatWave with Google or pick a unique @username.'}
                </p>
              </div>

              {/* Primary Google Sign-In Button (Connected to Preserved Firebase Handler) */}
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={loading}
                className="w-full min-h-[46px] py-3 px-4 rounded-2xl bg-white/[0.10] hover:bg-white/[0.15] border border-white/[0.20] hover:border-primary/60 text-text font-display font-semibold text-sm transition-all duration-200 active:scale-[0.985] disabled:opacity-50 flex items-center justify-center gap-3 shadow-sm"
              >
                <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                  />
                </svg>
                <span>Continue with Google</span>
              </button>

              {/* Divider */}
              <div className="my-6 flex items-center gap-3">
                <div className="h-px bg-white/[0.08] flex-1" />
                <span className="text-xs text-text-secondary font-medium">or with username</span>
                <div className="h-px bg-white/[0.08] flex-1" />
              </div>

              {/* Segmented Mode Switcher */}
              <div
                role="tablist"
                aria-label="Authentication mode"
                className="grid grid-cols-2 p-1 rounded-2xl bg-background/70 border border-white/[0.08] mb-5"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={isLogin}
                  onClick={() => handleSwitchMode(true)}
                  className={`min-h-[40px] py-2 text-xs font-display font-semibold rounded-xl transition-all duration-200 ${
                    isLogin
                      ? 'aurora-gradient-bg text-white shadow-aurora-sm'
                      : 'text-text-secondary hover:text-text'
                  }`}
                >
                  Log In
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={!isLogin}
                  onClick={() => handleSwitchMode(false)}
                  className={`min-h-[40px] py-2 text-xs font-display font-semibold rounded-xl transition-all duration-200 ${
                    !isLogin
                      ? 'aurora-gradient-bg text-white shadow-aurora-sm'
                      : 'text-text-secondary hover:text-text'
                  }`}
                >
                  Sign Up
                </button>
              </div>

              {error && (
                <div
                  role="alert"
                  className="bg-red-500/12 border border-red-500/35 text-red-300 px-3.5 py-2.5 rounded-xl mb-4 text-xs leading-relaxed"
                >
                  {error}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                {!isLogin && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="auth-fullname"
                      className="block text-xs font-medium text-text-secondary"
                    >
                      Full name
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-text-secondary">
                        <User size={16} />
                      </div>
                      <input
                        id="auth-fullname"
                        type="text"
                        placeholder="Shrey Sharma"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        required
                        autoComplete="name"
                        className="aurora-input w-full min-h-[44px] pl-10 pr-4 py-2.5 rounded-xl text-sm"
                      />
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <label
                    htmlFor="auth-identifier"
                    className="block text-xs font-medium text-text-secondary"
                  >
                    {isLogin ? 'Username or email' : 'Choose a username'}
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-text-secondary">
                      <AtSign size={16} />
                    </div>
                    <input
                      id="auth-identifier"
                      type="text"
                      placeholder={isLogin ? 'shrey_11 or email' : 'shrey_11'}
                      value={email}
                      onChange={(e) => setEmail(e.target.value.replace(/\s+/g, '').toLowerCase())}
                      required
                      autoComplete="username"
                      className="aurora-input w-full min-h-[44px] pl-10 pr-4 py-2.5 rounded-xl text-sm"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-medium text-text-secondary"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-text-secondary">
                      <Lock size={16} />
                    </div>
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      placeholder="At least 6 characters"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      minLength={6}
                      autoComplete={isLogin ? 'current-password' : 'new-password'}
                      className="aurora-input w-full min-h-[44px] pl-10 pr-11 py-2.5 rounded-xl text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute inset-y-0 right-0 px-3 flex items-center text-text-secondary hover:text-text transition-colors"
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="aurora-btn-primary w-full min-h-[46px] py-3 mt-1 rounded-2xl text-sm flex items-center justify-center gap-2"
                >
                  {loading ? (
                    <span
                      className="h-4 w-4 rounded-full border-2 border-white/40 border-t-white animate-spin"
                      role="status"
                      aria-label="Signing in"
                    />
                  ) : isLogin ? (
                    'Log In to ChatWave'
                  ) : (
                    'Create Free Account'
                  )}
                </button>
              </form>

              <p className="mt-6 pt-4 border-t border-white/[0.07] text-center text-xs text-text-secondary">
                Protected by Firebase Authentication · Real-time cloud sync
              </p>
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
