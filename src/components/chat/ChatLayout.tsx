import { useState, useEffect, useCallback, useRef } from 'react';
import { db } from '../../lib/firebase';
import {
  doc,
  getDoc,
  collection,
  query,
  where,
  onSnapshot,
  addDoc,
  updateDoc,
  serverTimestamp,
} from 'firebase/firestore';
import {
  LogOut,
  Settings as SettingsIcon,
  MessageSquare,
  UserCircle,
  ScanLine,
  Lock,
  Bell,
  Crown,
  Palette,
  Compass,
  PlusCircle,
} from 'lucide-react';
import SettingsModal from '../settings/SettingsModal';
import ProfileModal from '../profile/ProfileModal';
import QRScannerModal from '../settings/QRScannerModal';
import CallModal from '../call/CallModal';
import IncomingCallModal from '../call/IncomingCallModal';
import NotificationModal from '../notifications/NotificationModal';
import AdminDashboardModal from '../admin/AdminDashboardModal';
import Sidebar from './Sidebar';
import ChatRoom from './ChatRoom';
import MobileBottomNav, { type MobileTab } from './MobileBottomNav';
import StoriesBar, { type StoryGroup } from '../stories/StoriesBar';
import CreateStoryModal from '../stories/CreateStoryModal';
import StoryViewerModal from '../stories/StoryViewerModal';
import ChatWaveLogo from '../ui/ChatWaveLogo';
import UserAvatar from '../ui/UserAvatar';
import { usePresence, signOutWithPresence } from '../../hooks/usePresence';
import { useGlobalNotifications } from '../../hooks/useGlobalNotifications';
import { showSystemNotification } from '../../utils/notification';
import { useAuthStore } from '../../store/useAuthStore';
import { isAdmin } from '../../utils/admin';
import {
  countUnreadNotifications,
  resolveMobileBackAction,
  type MobileNavLayerState,
} from '../../utils/chatHelpers';
import { Toaster, toast } from 'react-hot-toast';

type DesktopSection = 'messages' | 'explore';

export default function ChatLayout() {
  const { user, userProfile } = useAuthStore();
  const isUserAdmin = isAdmin(userProfile, user);
  usePresence();

  // Navigation & Modal States
  const [desktopSection, setDesktopSection] = useState<DesktopSection>('messages');
  const [mobileTab, setMobileTab] = useState<MobileTab>('chats');
  const [showSettings, setShowSettings] = useState(false);
  const [showAdminDashboard, setShowAdminDashboard] = useState(false);
  const [showMyProfileModal, setShowMyProfileModal] = useState(false);
  const [viewingProfileUser, setViewingProfileUser] = useState<any | null>(null);
  const [showScanner, setShowScanner] = useState(false);
  const [activeChatUser, setActiveChatUser] = useState<any | null>(null);
  const [unreadChatCount, setUnreadChatCount] = useState(0);

  // Stories States
  const [showCreateStory, setShowCreateStory] = useState(false);
  const [activeStoryGroup, setActiveStoryGroup] = useState<StoryGroup | null>(null);

  // Notifications States
  const [showNotifications, setShowNotifications] = useState(false);
  const [unreadNotifCount, setUnreadNotifCount] = useState(0);

  useEffect(() => {
    if (!user?.uid) return;
    const q = query(collection(db, 'users', user.uid, 'inbox'));
    const unsub = onSnapshot(q, (snap) => {
      setUnreadNotifCount(countUnreadNotifications(snap.docs.map((d) => d.data())));
    });
    return () => unsub();
  }, [user?.uid]);

  const handleSelectChatFromNotif = useCallback((chatUser: any) => {
    setViewingProfileUser(null);
    setActiveChatUser(chatUser);
  }, []);

  const handleConversationDeleted = useCallback((deletedPeerUid: string) => {
    setActiveChatUser((prev: any) => (prev?.uid === deletedPeerUid ? null : prev));
    setViewingProfileUser((prev: any) => (prev?.uid === deletedPeerUid ? null : prev));
  }, []);

  // Mobile & PWA hardware/gesture Back button support:
  // Dismisses open modals -> active chat -> non-home mobile tab instead of exiting the entire app.
  const layerStateRef = useRef<MobileNavLayerState>({});
  const hasHistoryGuardRef = useRef(false);
  const ignoreNextPopRef = useRef(false);

  const currentLayerState: MobileNavLayerState = {
    showAdminDashboard,
    showSettings,
    showNotifications,
    showScanner,
    showCreateStory,
    hasActiveStory: Boolean(activeStoryGroup),
    hasViewingProfile: Boolean(viewingProfileUser),
    showMyProfileModal,
    hasActiveChat: Boolean(activeChatUser),
    mobileTab,
  };
  layerStateRef.current = currentLayerState;

  const hasActiveBackLayer = resolveMobileBackAction(currentLayerState) !== 'none';

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (hasActiveBackLayer && !hasHistoryGuardRef.current) {
      window.history.pushState({ chatwaveGuard: true }, '', window.location.href);
      hasHistoryGuardRef.current = true;
    } else if (!hasActiveBackLayer && hasHistoryGuardRef.current) {
      hasHistoryGuardRef.current = false;
      if (window.history.state?.chatwaveGuard) {
        ignoreNextPopRef.current = true;
        window.history.back();
      }
    }
  }, [hasActiveBackLayer]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePopState = () => {
      if (ignoreNextPopRef.current) {
        ignoreNextPopRef.current = false;
        return;
      }

      hasHistoryGuardRef.current = false;
      const prev = layerStateRef.current;
      const action = resolveMobileBackAction(prev);
      const next: MobileNavLayerState = { ...prev };

      switch (action) {
        case 'close-admin':
          setShowAdminDashboard(false);
          next.showAdminDashboard = false;
          break;
        case 'close-settings':
          setShowSettings(false);
          next.showSettings = false;
          break;
        case 'close-notifications':
          setShowNotifications(false);
          next.showNotifications = false;
          break;
        case 'close-scanner':
          setShowScanner(false);
          next.showScanner = false;
          break;
        case 'close-create-story':
          setShowCreateStory(false);
          next.showCreateStory = false;
          break;
        case 'close-story':
          setActiveStoryGroup(null);
          next.hasActiveStory = false;
          break;
        case 'close-viewing-profile':
          setViewingProfileUser(null);
          next.hasViewingProfile = false;
          break;
        case 'close-my-profile':
          setShowMyProfileModal(false);
          next.showMyProfileModal = false;
          break;
        case 'close-chat':
          setActiveChatUser(null);
          next.hasActiveChat = false;
          break;
        case 'go-chats-tab':
          setMobileTab('chats');
          next.mobileTab = 'chats';
          break;
        case 'none':
        default:
          break;
      }

      // If another in-app layer is still open beneath the dismissed one, re-arm the Back guard immediately
      if (action !== 'none' && resolveMobileBackAction(next) !== 'none') {
        window.history.pushState({ chatwaveGuard: true }, '', window.location.href);
        hasHistoryGuardRef.current = true;
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useGlobalNotifications({
    activeChatUid: activeChatUser?.uid || null,
    onSelectChat: handleSelectChatFromNotif,
  });

  // Audio / Video Call States
  const [activeCall, setActiveCall] = useState<{
    callId: string;
    isCaller: boolean;
    callType: 'video' | 'audio';
    remoteUser: any;
  } | null>(null);

  const [incomingCall, setIncomingCall] = useState<any | null>(null);

  // 1. Real-time Listener for Incoming Calls to Current User
  useEffect(() => {
    if (!user?.uid) return;

    const q = query(
      collection(db, 'calls'),
      where('receiverId', '==', user.uid),
      where('status', '==', 'calling'),
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      snapshot.docChanges().forEach((change) => {
        const callData: any = { id: change.doc.id, ...change.doc.data() };
        if (change.type === 'added') {
          setIncomingCall(callData);
          showSystemNotification(
            `Incoming ${callData.type === 'video' ? 'Video' : 'Audio'} Call`,
            `${callData.callerName || 'Someone'} is calling you... Click to answer`,
            callData.callerPhotoURL || '/favicon.svg',
          );
          toast(
            `Incoming ${callData.type === 'video' ? 'Video' : 'Audio'} Call from ${callData.callerName || 'Someone'}`,
            { duration: 7000 },
          );
        } else if (change.type === 'modified') {
          if (callData.status !== 'calling') {
            setIncomingCall((prev: any) => (prev?.id === change.doc.id ? null : prev));
          } else {
            setIncomingCall((prev: any) => (prev?.id === change.doc.id ? callData : prev));
          }
        } else if (change.type === 'removed') {
          setIncomingCall((prev: any) => (prev?.id === change.doc.id ? null : prev));
        }
      });
    });

    return () => unsubscribe();
  }, [user?.uid]);

  // 2. Start an Outgoing Call
  const handleStartCall = async (type: 'video' | 'audio', overrideUser?: any) => {
    const targetUser = overrideUser || activeChatUser;
    if (!user || !targetUser) return;

    try {
      const callDocRef = await addDoc(collection(db, 'calls'), {
        callerId: user.uid,
        callerName: userProfile?.name || user.displayName || user.email || 'Friend',
        callerPhotoURL: userProfile?.photoURL || user.photoURL || '',
        receiverId: targetUser.uid,
        receiverName: targetUser.name || 'User',
        receiverPhotoURL: targetUser.photoURL || '',
        status: 'calling',
        type,
        createdAt: serverTimestamp(),
      });

      setActiveCall({
        callId: callDocRef.id,
        isCaller: true,
        callType: type,
        remoteUser: targetUser,
      });
    } catch (err: any) {
      console.error('Failed to start call:', err);
      toast.error('Call failed to initialize: ' + err.message);
    }
  };

  // 3. Accept Incoming Call
  const handleAcceptIncomingCall = () => {
    if (!incomingCall) return;
    setActiveCall({
      callId: incomingCall.id,
      isCaller: false,
      callType: incomingCall.type,
      remoteUser: {
        uid: incomingCall.callerId,
        name: incomingCall.callerName,
        photoURL: incomingCall.callerPhotoURL,
      },
    });
    setIncomingCall(null);
  };

  // 4. Decline Incoming Call
  const handleDeclineIncomingCall = async () => {
    if (!incomingCall) return;
    try {
      await updateDoc(doc(db, 'calls', incomingCall.id), {
        status: 'declined',
        endedAt: serverTimestamp(),
      });
    } catch {
      // Ignore cleanup error
    }
    setIncomingCall(null);
  };

  // 5. Handle URL scanning: ?user=UID
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const scannedUid = urlParams.get('user');
    if (scannedUid) {
      if (user && scannedUid === user.uid) {
        toast('This is your own QR code!');
      } else {
        getDoc(doc(db, 'users', scannedUid))
          .then((d) => {
            if (d.exists()) {
              setViewingProfileUser({ uid: d.id, ...d.data() });
            } else {
              toast.error('User not found in database');
            }
          })
          .catch((err) => {
            console.error('Error finding scanned user:', err);
            toast.error('Could not load scanned user');
          });
      }
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, [user]);

  const myDisplayName = userProfile?.name || user?.displayName || 'ChatWave User';
  const myAvatarUrl = userProfile?.photoURL || user?.photoURL || '';

  return (
    <div className="flex h-full w-full overflow-hidden bg-background text-text relative select-none">
      <Toaster
        position="top-center"
        toastOptions={{
          style: {
            background: 'var(--color-surface)',
            color: 'var(--color-text)',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            borderRadius: '14px',
            fontSize: '13px',
            boxShadow: '0 18px 40px -12px rgba(2, 6, 23, 0.7)',
          },
        }}
      />

      {/* =========================================
          DESKTOP MULTI-PANEL WORKSPACE (md:)
          ========================================= */}

      {/* Panel 1 — Desktop Navigation Sidebar (lg:) */}
      <aside
        aria-label="Primary navigation"
        className="hidden lg:flex w-[228px] xl:w-[244px] flex-shrink-0 flex-col bg-background-secondary/90 backdrop-blur-2xl border-r border-white/[0.08] h-full overflow-hidden"
      >
        {/* Brand Header */}
        <div className="px-5 pt-5 pb-4 flex items-center justify-between">
          <ChatWaveLogo size="md" />
        </div>

        {/* User Profile Card */}
        <div className="px-3.5 pb-4">
          <button
            type="button"
            onClick={() => setShowMyProfileModal(true)}
            className="w-full flex items-center gap-3 p-2.5 rounded-2xl bg-surface/65 hover:bg-surface border border-white/[0.07] transition-all text-left group"
          >
            <UserAvatar src={myAvatarUrl} name={myDisplayName} size="sm" isOnline ring="subtle" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="font-display font-semibold text-sm text-text truncate group-hover:text-white">
                  {myDisplayName}
                </span>
                {isUserAdmin && (
                  <Crown size={13} className="text-amber-400 shrink-0" aria-label="Administrator" />
                )}
              </div>
              <p className="text-xs text-emerald-400 truncate">Online</p>
            </div>
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 px-3 space-y-1 overflow-y-auto">
          <button
            type="button"
            onClick={() => setDesktopSection('messages')}
            className={`w-full min-h-[42px] px-3.5 py-2.5 rounded-xl flex items-center justify-between text-sm font-display font-medium transition-all duration-150 ${
              desktopSection === 'messages'
                ? 'aurora-gradient-bg text-white shadow-aurora-sm'
                : 'text-text-secondary hover:text-text hover:bg-white/[0.05]'
            }`}
          >
            <span className="flex items-center gap-3">
              <MessageSquare size={18} />
              <span>Messages</span>
            </span>
            {unreadChatCount > 0 && (
              <span
                className={`px-2 py-0.5 rounded-lg text-[11px] font-mono tabular-nums font-bold ${
                  desktopSection === 'messages'
                    ? 'bg-white/20 text-white'
                    : 'bg-primary/25 text-text'
                }`}
              >
                {unreadChatCount > 99 ? '99+' : unreadChatCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setDesktopSection('explore')}
            className={`w-full min-h-[42px] px-3.5 py-2.5 rounded-xl flex items-center gap-3 text-sm font-display font-medium transition-all duration-150 ${
              desktopSection === 'explore'
                ? 'aurora-gradient-bg text-white shadow-aurora-sm'
                : 'text-text-secondary hover:text-text hover:bg-white/[0.05]'
            }`}
          >
            <Compass size={18} />
            <span>Explore</span>
          </button>

          <button
            type="button"
            onClick={() => setShowCreateStory(true)}
            className="w-full min-h-[42px] px-3.5 py-2.5 rounded-xl flex items-center gap-3 text-sm font-display font-medium text-text-secondary hover:text-text hover:bg-white/[0.05] transition-all duration-150"
          >
            <PlusCircle size={18} />
            <span>New Story</span>
          </button>

          <button
            type="button"
            onClick={() => setShowNotifications(true)}
            className="w-full min-h-[42px] px-3.5 py-2.5 rounded-xl flex items-center justify-between text-sm font-display font-medium text-text-secondary hover:text-text hover:bg-white/[0.05] transition-all duration-150"
          >
            <span className="flex items-center gap-3">
              <Bell size={18} />
              <span>Notifications</span>
            </span>
            {unreadNotifCount > 0 && (
              <span className="px-2 py-0.5 rounded-lg bg-rose-500/90 text-white text-[11px] font-mono tabular-nums font-bold">
                {unreadNotifCount > 9 ? '9+' : unreadNotifCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowMyProfileModal(true)}
            className="w-full min-h-[42px] px-3.5 py-2.5 rounded-xl flex items-center gap-3 text-sm font-display font-medium text-text-secondary hover:text-text hover:bg-white/[0.05] transition-all duration-150"
          >
            <UserCircle size={18} />
            <span>Profile</span>
          </button>

          <button
            type="button"
            onClick={() => setShowSettings(true)}
            className="w-full min-h-[42px] px-3.5 py-2.5 rounded-xl flex items-center gap-3 text-sm font-display font-medium text-text-secondary hover:text-text hover:bg-white/[0.05] transition-all duration-150"
          >
            <SettingsIcon size={18} />
            <span>Settings</span>
          </button>

          {isUserAdmin && (
            <button
              type="button"
              onClick={() => setShowAdminDashboard(true)}
              className="w-full min-h-[42px] px-3.5 py-2.5 rounded-xl flex items-center gap-3 text-sm font-display font-semibold text-amber-300 hover:bg-amber-500/12 border border-amber-500/20 mt-2 transition-all duration-150"
            >
              <Crown size={17} />
              <span>Admin Center</span>
            </button>
          )}
        </nav>

        {/* Bottom Utility Actions */}
        <div className="p-3 border-t border-white/[0.07] space-y-1">
          <button
            type="button"
            onClick={() => setShowScanner(true)}
            className="w-full min-h-[40px] px-3.5 py-2 rounded-xl flex items-center gap-3 text-xs font-display font-semibold text-text-secondary hover:text-text hover:bg-white/[0.06] transition-colors"
          >
            <ScanLine size={16} className="text-accent" />
            <span>Scan QR Code</span>
          </button>
          <button
            type="button"
            onClick={() => signOutWithPresence()}
            className="w-full min-h-[40px] px-3.5 py-2 rounded-xl flex items-center gap-3 text-xs font-display font-semibold text-red-400 hover:bg-red-500/12 transition-colors"
          >
            <LogOut size={16} />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Panel 2 — Conversation / Explore Workspace (md:) */}
      <section
        aria-label={desktopSection === 'explore' ? 'Explore users' : 'Conversations'}
        className="hidden md:flex w-[316px] lg:w-[332px] xl:w-[356px] flex-shrink-0 border-r border-white/[0.08] flex-col bg-background-secondary/55 backdrop-blur-xl h-full overflow-hidden"
      >
        {/* Panel 2 Header */}
        <div className="flex-shrink-0 px-4 pt-4 pb-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="lg:hidden">
              <ChatWaveLogo size="sm" showWordmark={false} />
            </div>
            <h1 className="font-display font-bold text-xl text-text tracking-tight truncate">
              {desktopSection === 'explore' ? 'Explore' : 'Messages'}
            </h1>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {/* Tablet Quick Controls (shown when Panel 1 is hidden on md..lg) */}
            <div className="flex lg:hidden items-center gap-1">
              {isUserAdmin && (
                <button
                  type="button"
                  onClick={() => setShowAdminDashboard(true)}
                  aria-label="Open Admin Command Center"
                  className="p-2 rounded-xl text-amber-300 hover:bg-amber-500/15 transition-colors"
                >
                  <Crown size={17} />
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowMyProfileModal(true)}
                aria-label="Open My Profile"
                className="p-2 rounded-xl text-text-secondary hover:text-text hover:bg-white/[0.07] transition-colors"
              >
                <UserCircle size={18} />
              </button>
              <button
                type="button"
                onClick={() => setShowNotifications(true)}
                aria-label="Open Notifications"
                className="relative p-2 rounded-xl text-text-secondary hover:text-text hover:bg-white/[0.07] transition-colors"
              >
                <Bell size={18} />
                {unreadNotifCount > 0 && (
                  <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-rose-500" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setShowSettings(true)}
                aria-label="Open Settings"
                className="p-2 rounded-xl text-text-secondary hover:text-text hover:bg-white/[0.07] transition-colors"
              >
                <SettingsIcon size={18} />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowScanner(true)}
              aria-label="Scan QR Code"
              className="p-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-text-secondary hover:text-accent transition-colors"
              title="Scan QR code"
            >
              <ScanLine size={17} />
            </button>
          </div>
        </div>

        {/* Stories Bar (shown in Messages mode) */}
        {desktopSection === 'messages' && (
          <StoriesBar
            onOpenCreate={() => setShowCreateStory(true)}
            onViewStory={(group) => setActiveStoryGroup(group)}
          />
        )}

        {/* Conversations / Discovery List */}
        <div className="flex-1 overflow-hidden">
          <Sidebar
            mode={desktopSection === 'explore' ? 'search' : 'chats'}
            activeChatUid={activeChatUser?.uid || null}
            onUnreadCountChange={setUnreadChatCount}
            onSelectChat={(selected) => {
              setViewingProfileUser(null);
              setActiveChatUser(selected);
              if (desktopSection === 'explore') setDesktopSection('messages');
            }}
            onSelectUser={(selected) => setViewingProfileUser(selected)}
            onOpenScanner={() => setShowScanner(true)}
            onConversationDeleted={handleConversationDeleted}
          />
        </div>
      </section>

      {/* Panel 3 (+ Expandable Panel 4) — Main Chat Workspace (md:) */}
      <main className="hidden md:flex flex-1 min-w-0 flex-col bg-background/40 relative h-full overflow-hidden">
        {activeChatUser ? (
          <ChatRoom
            activeUser={activeChatUser}
            onBack={() => setActiveChatUser(null)}
            onViewProfile={() => setViewingProfileUser(activeChatUser)}
            onStartCall={(type) => handleStartCall(type)}
          />
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-10 text-center relative overflow-hidden">
            <div
              aria-hidden="true"
              className="absolute w-[420px] h-[420px] rounded-full blur-[120px] pointer-events-none opacity-35"
              style={{ background: 'radial-gradient(circle, rgba(121,87,255,0.45), transparent 70%)' }}
            />

            <div className="relative z-10 flex flex-col items-center max-w-md space-y-6 animate-aurora-in">
              <div className="w-20 h-20 rounded-3xl bg-surface/90 border border-white/[0.1] flex items-center justify-center shadow-panel">
                <ChatWaveLogo size="lg" showWordmark={false} />
              </div>

              <div className="space-y-2">
                <h2 className="font-display text-2xl font-bold text-text tracking-tight">
                  Select a conversation
                </h2>
                <p className="text-sm text-text-secondary leading-relaxed">
                  Choose a thread from the left to start messaging, share photos or voice notes, or launch an HD audio or video call.
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setDesktopSection('explore')}
                  className="aurora-btn-primary min-h-[42px] px-5 py-2.5 rounded-xl text-xs inline-flex items-center gap-2"
                >
                  <Compass size={15} />
                  <span>Explore People</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowSettings(true)}
                  className="min-h-[42px] px-4 py-2.5 rounded-xl bg-surface/90 hover:bg-surface-elevated border border-white/[0.09] text-text text-xs font-display font-semibold transition-colors inline-flex items-center gap-2"
                >
                  <Palette size={15} className="text-accent" />
                  <span>Theme Studio</span>
                </button>
              </div>

              <div className="pt-2 text-xs text-text-secondary/80 flex items-center gap-2">
                <Lock size={12} className="text-primary" />
                <span>Real-time messages · 24h stories · Peer-to-peer HD calls</span>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* =========================================
          MOBILE NATIVE-APP LAYOUT (< md)
          ========================================= */}
      <div className="md:hidden flex flex-1 flex-col h-full min-h-0 w-full overflow-hidden relative">
        {activeChatUser ? (
          <div className="flex-1 flex flex-col h-full min-h-0 w-full overflow-hidden">
            <ChatRoom
              activeUser={activeChatUser}
              onBack={() => setActiveChatUser(null)}
              onViewProfile={() => setViewingProfileUser(activeChatUser)}
              onStartCall={(type) => handleStartCall(type)}
            />
          </div>
        ) : (
          <div className="flex-1 flex flex-col h-full min-h-0 overflow-hidden pb-[66px]">
            {/* Tab 1: Chats */}
            {mobileTab === 'chats' && (
              <div className="flex-1 flex flex-col h-full min-h-0 overflow-hidden">
                <header className="flex-shrink-0 px-4 py-2.5 border-b border-white/[0.08] flex justify-between items-center bg-background-secondary/90 backdrop-blur-xl pt-safe">
                  <ChatWaveLogo size="sm" />
                  <div className="flex items-center gap-1">
                    {isUserAdmin && (
                      <button
                        type="button"
                        onClick={() => setShowAdminDashboard(true)}
                        aria-label="Open Admin Command Center"
                        className="min-h-[40px] min-w-[40px] rounded-xl bg-amber-500/15 text-amber-300 border border-amber-500/30 flex items-center justify-center"
                      >
                        <Crown size={17} />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowSettings(true)}
                      aria-label="Open Theme Studio and Settings"
                      className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-white/[0.08] text-text-secondary hover:text-text flex items-center justify-center transition-colors"
                    >
                      <Palette size={18} />
                    </button>
                    <button
                      type="button"
                      onClick={() => signOutWithPresence()}
                      aria-label="Sign out"
                      className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-red-500/15 text-red-400 flex items-center justify-center transition-colors"
                    >
                      <LogOut size={18} />
                    </button>
                  </div>
                </header>

                <StoriesBar
                  onOpenCreate={() => setShowCreateStory(true)}
                  onViewStory={(group) => setActiveStoryGroup(group)}
                />

                <div className="flex-1 overflow-hidden">
                  <Sidebar
                    mode="chats"
                    activeChatUid={null}
                    onUnreadCountChange={setUnreadChatCount}
                    onSelectChat={(selected) => {
                      setViewingProfileUser(null);
                      setActiveChatUser(selected);
                    }}
                    onSelectUser={(selected) => setViewingProfileUser(selected)}
                    onOpenScanner={() => setShowScanner(true)}
                    onConversationDeleted={handleConversationDeleted}
                  />
                </div>
              </div>
            )}

            {/* Tab 2: Explore */}
            {mobileTab === 'search' && (
              <div className="flex-1 flex flex-col h-full overflow-hidden">
                <header className="flex-shrink-0 px-4 py-3 border-b border-white/[0.08] bg-background-secondary/90 backdrop-blur-xl pt-safe">
                  <h1 className="font-display font-bold text-lg text-text">Explore</h1>
                </header>
                <div className="flex-1 overflow-hidden">
                  <Sidebar
                    mode="search"
                    onSelectChat={(selected) => {
                      setViewingProfileUser(null);
                      setActiveChatUser(selected);
                    }}
                    onSelectUser={(selected) => setViewingProfileUser(selected)}
                    onOpenScanner={() => setShowScanner(true)}
                  />
                </div>
              </div>
            )}

            {/* Tab 3: Profile */}
            {mobileTab === 'profile' && (
              <div className="flex-1 flex flex-col h-full overflow-y-auto pt-safe">
                <ProfileModal
                  embedded={true}
                  onOpenSettings={() => setShowSettings(true)}
                  onSelectUser={(selected) => setViewingProfileUser(selected)}
                  onStartChat={(chatUser) => {
                    setViewingProfileUser(null);
                    setActiveChatUser(chatUser);
                  }}
                />
              </div>
            )}

            <MobileBottomNav
              activeTab={mobileTab}
              onTabChange={(tab) => setMobileTab(tab)}
              onOpenScanner={() => setShowScanner(true)}
              onOpenNotifications={() => setShowNotifications(true)}
              unreadNotifCount={unreadNotifCount}
              unreadChatCount={unreadChatCount}
            />
          </div>
        )}
      </div>

      {/* =========================================
          MODALS & OVERLAYS
          ========================================= */}

      {activeCall && (
        <CallModal
          callId={activeCall.callId}
          isCaller={activeCall.isCaller}
          callType={activeCall.callType}
          remoteUser={activeCall.remoteUser}
          onEndCall={() => setActiveCall(null)}
        />
      )}

      {incomingCall && !activeCall && (
        <IncomingCallModal
          call={incomingCall}
          onAccept={handleAcceptIncomingCall}
          onDecline={handleDeclineIncomingCall}
        />
      )}

      {showSettings && (
        <SettingsModal
          onClose={() => setShowSettings(false)}
          onOpenAdmin={() => setShowAdminDashboard(true)}
        />
      )}

      {showAdminDashboard && (
        <AdminDashboardModal onClose={() => setShowAdminDashboard(false)} />
      )}

      {showMyProfileModal && (
        <ProfileModal
          onClose={() => setShowMyProfileModal(false)}
          onOpenSettings={() => {
            setShowMyProfileModal(false);
            setShowSettings(true);
          }}
          onSelectUser={(selected) => {
            setShowMyProfileModal(false);
            setViewingProfileUser(selected);
          }}
          onStartChat={(chatUser) => {
            setShowMyProfileModal(false);
            setActiveChatUser(chatUser);
          }}
        />
      )}

      {viewingProfileUser && (
        <ProfileModal
          initialProfile={viewingProfileUser}
          targetUid={viewingProfileUser.uid}
          onClose={() => setViewingProfileUser(null)}
          onSelectUser={(selected) => {
            if (user && selected.uid === user.uid) {
              setViewingProfileUser(null);
              setShowMyProfileModal(true);
            } else {
              setViewingProfileUser(selected);
            }
          }}
          onStartChat={(chatUser) => {
            setViewingProfileUser(null);
            setActiveChatUser(chatUser);
          }}
        />
      )}

      {showScanner && (
        <QRScannerModal
          onClose={() => setShowScanner(false)}
          onScan={(scannedUid) => {
            if (user && scannedUid === user.uid) {
              toast('This is your own QR code!');
              return;
            }
            getDoc(doc(db, 'users', scannedUid))
              .then((d) => {
                if (d.exists()) {
                  setViewingProfileUser({ uid: d.id, ...d.data() });
                } else {
                  toast.error('User not found in database');
                }
              })
              .catch((err) => {
                toast.error('Error loading user: ' + err.message);
              });
          }}
        />
      )}

      {showCreateStory && <CreateStoryModal onClose={() => setShowCreateStory(false)} />}

      {activeStoryGroup && (
        <StoryViewerModal
          group={activeStoryGroup}
          onClose={() => setActiveStoryGroup(null)}
        />
      )}

      {showNotifications && (
        <NotificationModal
          onClose={() => setShowNotifications(false)}
          onStartCall={(targetUser, type) => {
            setActiveChatUser(targetUser);
            handleStartCall(type, targetUser);
          }}
          onSelectChat={(chatUser) => {
            setViewingProfileUser(null);
            setActiveChatUser(chatUser);
            setShowNotifications(false);
          }}
        />
      )}
    </div>
  );
}
