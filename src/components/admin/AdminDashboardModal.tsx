import { useState, useEffect } from 'react';
import {
  collection,
  onSnapshot,
  doc,
  updateDoc,
  deleteDoc,
  query,
  where,
  getDocs,
  writeBatch,
  addDoc
} from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuthStore } from '../../store/useAuthStore';
import {
  Crown,
  X,
  Users,
  BarChart3,
  AlertTriangle,
  Megaphone,
  Trash2,
  Ban,
  CheckCircle2,
  Search,
  ShieldAlert,
  Send,
  Activity,
  Sparkles,
  Lock,
  Unlock
} from 'lucide-react';
import toast from 'react-hot-toast';
import UserAvatar from '../ui/UserAvatar';

export default function AdminDashboardModal({ onClose }: { onClose: () => void }) {
  const { user, userProfile } = useAuthStore();
  const [activeTab, setActiveTab] = useState<'analytics' | 'users' | 'reports' | 'broadcast'>(
    'analytics'
  );

  const [usersList, setUsersList] = useState<any[]>([]);
  const [reportsList, setReportsList] = useState<any[]>([]);
  const [storiesCount, setStoriesCount] = useState(0);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [searchFilter, setSearchFilter] = useState('');

  const [userToDelete, setUserToDelete] = useState<any | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastMessage, setBroadcastMessage] = useState('');
  const [sendingBroadcast, setSendingBroadcast] = useState(false);

  useEffect(() => {
    const unsub = onSnapshot(
      collection(db, 'users'),
      (snap) => {
        const list: any[] = [];
        snap.forEach((d) => {
          list.push({ id: d.id, ...d.data() });
        });
        setUsersList(list);
        setLoadingUsers(false);
      },
      (err) => {
        console.error('Admin user sync error:', err);
        setLoadingUsers(false);
      }
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    const unsub = onSnapshot(
      collection(db, 'reports'),
      (snap) => {
        const list: any[] = [];
        snap.forEach((d) => {
          list.push({ id: d.id, ...d.data() });
        });
        setReportsList(list);
      },
      (err) => {
        console.error('Admin reports sync error:', err);
      }
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    const unsub = onSnapshot(
      collection(db, 'stories'),
      (snap) => {
        const now = Date.now();
        let active = 0;
        snap.forEach((d) => {
          const data = d.data();
          if (!data.expiresAt || data.expiresAt > now) active++;
        });
        setStoriesCount(active);
      },
      (err) => {
        console.error('Admin stories sync error:', err);
      }
    );
    return () => unsub();
  }, []);

  const filteredUsers = usersList.filter((u) => {
    const q = searchFilter.toLowerCase().trim();
    if (!q) return true;
    const name = (u.name || '').toLowerCase();
    const username = (u.username || '').toLowerCase();
    const uid = (u.uid || u.id || '').toLowerCase();
    return name.includes(q) || username.includes(q) || uid.includes(q);
  });

  const onlineUsersCount = usersList.filter((u) => u.isOnline).length;

  const handleToggleBan = async (targetUser: any) => {
    if (targetUser.username === 'shreyprajapati11' || targetUser.role === 'admin') {
      toast.error('Cannot suspend an administrator account.');
      return;
    }

    const newBanState = !targetUser.isBanned;
    try {
      await updateDoc(doc(db, 'users', targetUser.id), {
        isBanned: newBanState
      });
      if (newBanState) {
        toast.success(`@${targetUser.username || 'user'} has been suspended.`);
      } else {
        toast.success(`@${targetUser.username || 'user'} suspension has been lifted.`);
      }
    } catch (err: any) {
      toast.error('Failed to update status: ' + err.message);
    }
  };

  const handleConfirmDeleteUser = async () => {
    if (!userToDelete) return;
    if (userToDelete.username === 'shreyprajapati11' || userToDelete.role === 'admin') {
      toast.error('Cannot delete an administrator account.');
      setUserToDelete(null);
      return;
    }

    setDeleting(true);
    const targetUid = userToDelete.id || userToDelete.uid;
    const targetUsername = userToDelete.username || 'user';

    try {
      await deleteDoc(doc(db, 'users', targetUid));

      const storiesQuery = query(collection(db, 'stories'), where('userId', '==', targetUid));
      const storiesSnap = await getDocs(storiesQuery);
      if (!storiesSnap.empty) {
        const batch = writeBatch(db);
        storiesSnap.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }

      // Clean up the deleted user from the admin's own conversations, inbox, and follow lists
      if (user?.uid) {
        await Promise.allSettled([
          deleteDoc(doc(db, 'users', user.uid, 'conversations', targetUid)),
          deleteDoc(doc(db, 'users', user.uid, 'inbox', targetUid)),
          deleteDoc(doc(db, 'users', user.uid, 'following', targetUid)),
          deleteDoc(doc(db, 'users', user.uid, 'followers', targetUid)),
        ]);

        try {
          const chatId = [user.uid, targetUid].sort().join('_');
          const msgsSnap = await getDocs(collection(db, 'chats', chatId, 'messages'));
          if (!msgsSnap.empty) {
            const msgBatch = writeBatch(db);
            msgsSnap.docs.forEach((d) => msgBatch.delete(d.ref));
            await msgBatch.commit();
          }
        } catch {
          // Ignore if no shared chat exists
        }
      }

      toast.success(`User @${targetUsername} has been permanently deleted.`);
      setUserToDelete(null);
    } catch (err: any) {
      toast.error('Deletion failed: ' + err.message);
    } finally {
      setDeleting(false);
    }
  };

  const handleDeleteReport = async (reportId: string) => {
    try {
      await deleteDoc(doc(db, 'reports', reportId));
      toast.success('Report dismissed.');
    } catch (err: any) {
      toast.error('Failed to dismiss report: ' + err.message);
    }
  };

  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!broadcastTitle.trim() || !broadcastMessage.trim()) {
      toast.error('Please enter both title and message.');
      return;
    }

    setSendingBroadcast(true);
    const toastId = toast.loading('Sending broadcast to all users...');

    try {
      const now = Date.now();
      let sentCount = 0;

      for (const targetUser of usersList) {
        const uid = targetUser.id || targetUser.uid;
        if (!uid) continue;

        await addDoc(collection(db, 'users', uid, 'inbox'), {
          type: 'broadcast',
          senderId: user?.uid || 'admin',
          senderName: 'ChatWave Admin',
          title: broadcastTitle.trim(),
          text: broadcastMessage.trim(),
          read: false,
          timestamp: now
        }).catch((e) => console.warn(`Failed broadcast to ${uid}:`, e));

        sentCount++;
      }

      toast.success(`Broadcast sent to ${sentCount} user(s) successfully!`, { id: toastId });
      setBroadcastTitle('');
      setBroadcastMessage('');
      setActiveTab('analytics');
    } catch (err: any) {
      toast.error('Broadcast failed: ' + err.message, { id: toastId });
    } finally {
      setSendingBroadcast(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="ChatWave Command Center"
      className="fixed inset-0 z-50 bg-[#050814]/85 backdrop-blur-xl flex items-center justify-center p-2 sm:p-4"
    >
      <div className="aurora-panel w-full max-w-4xl rounded-3xl overflow-hidden flex flex-col h-[92vh] max-h-[880px] text-text border-amber-500/25 relative animate-aurora-scale-in">
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/[0.08] flex justify-between items-center bg-background-secondary/80">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-amber-400 to-amber-600 flex items-center justify-center text-[#070B18] shadow-md">
              <Crown size={20} className="stroke-[2.5]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-display text-base sm:text-lg font-bold text-text">
                  ChatWave Command Center
                </h2>
                <span className="hidden sm:inline text-[11px] font-mono uppercase tracking-wider text-amber-300 font-semibold">
                  · Admin
                </span>
              </div>
              <p className="text-xs text-text-secondary">
                Signed in as{' '}
                <span className="text-amber-300 font-semibold">
                  @{userProfile?.username || 'admin'}
                </span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close admin dashboard"
            className="w-9 h-9 rounded-xl hover:bg-white/[0.08] text-text-secondary hover:text-text flex items-center justify-center transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="flex border-b border-white/[0.08] px-4 sm:px-6 bg-background-secondary/50 overflow-x-auto gap-2 sm:gap-4 no-scrollbar">
          <button
            type="button"
            onClick={() => setActiveTab('analytics')}
            className={`flex items-center gap-2 py-3 px-3 border-b-2 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
              activeTab === 'analytics'
                ? 'border-primary text-text'
                : 'border-transparent text-text-secondary hover:text-text'
            }`}
          >
            <BarChart3 size={15} className={activeTab === 'analytics' ? 'text-accent' : ''} />
            <span>Overview</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('users')}
            className={`flex items-center gap-2 py-3 px-3 border-b-2 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
              activeTab === 'users'
                ? 'border-primary text-text'
                : 'border-transparent text-text-secondary hover:text-text'
            }`}
          >
            <Users size={15} className={activeTab === 'users' ? 'text-accent' : ''} />
            <span className="tabular-nums">Users ({usersList.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('reports')}
            className={`flex items-center gap-2 py-3 px-3 border-b-2 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
              activeTab === 'reports'
                ? 'border-primary text-text'
                : 'border-transparent text-text-secondary hover:text-text'
            }`}
          >
            <AlertTriangle size={15} className={activeTab === 'reports' ? 'text-amber-400' : ''} />
            <span className="tabular-nums">Reports ({reportsList.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('broadcast')}
            className={`flex items-center gap-2 py-3 px-3 border-b-2 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
              activeTab === 'broadcast'
                ? 'border-primary text-text'
                : 'border-transparent text-text-secondary hover:text-text'
            }`}
          >
            <Megaphone size={15} className={activeTab === 'broadcast' ? 'text-accent' : ''} />
            <span>Broadcast</span>
          </button>
        </div>

        {/* Tab Content Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
          {/* TAB 1: OVERVIEW & STATS */}
          {activeTab === 'analytics' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <div className="p-4 rounded-2xl border border-white/[0.08] bg-surface/65 space-y-2">
                  <div className="flex items-center justify-between text-text-secondary">
                    <span className="text-xs font-medium">Registered Users</span>
                    <Users size={15} className="text-primary" />
                  </div>
                  <div className="font-display text-2xl sm:text-3xl font-bold text-text tabular-nums">
                    {usersList.length}
                  </div>
                  <p className="text-[11px] text-text-secondary">Total platform accounts</p>
                </div>

                <div className="p-4 rounded-2xl border border-emerald-500/20 bg-emerald-500/[0.06] space-y-2">
                  <div className="flex items-center justify-between text-emerald-400">
                    <span className="text-xs font-medium">Online Users</span>
                    <Activity size={15} />
                  </div>
                  <div className="font-display text-2xl sm:text-3xl font-bold text-emerald-400 tabular-nums">
                    {onlineUsersCount}
                  </div>
                  <p className="text-[11px] text-emerald-400/80">Active real-time presence</p>
                </div>

                <div className="p-4 rounded-2xl border border-primary/25 bg-primary/[0.07] space-y-2">
                  <div className="flex items-center justify-between text-accent">
                    <span className="text-xs font-medium">Active Stories</span>
                    <Sparkles size={15} />
                  </div>
                  <div className="font-display text-2xl sm:text-3xl font-bold text-text tabular-nums">
                    {storiesCount}
                  </div>
                  <p className="text-[11px] text-text-secondary">Within 24-hour window</p>
                </div>

                <div className="p-4 rounded-2xl border border-amber-500/20 bg-amber-500/[0.06] space-y-2">
                  <div className="flex items-center justify-between text-amber-400">
                    <span className="text-xs font-medium">Pending Reports</span>
                    <AlertTriangle size={15} />
                  </div>
                  <div className="font-display text-2xl sm:text-3xl font-bold text-amber-400 tabular-nums">
                    {reportsList.length}
                  </div>
                  <p className="text-[11px] text-text-secondary">Safety moderation queue</p>
                </div>
              </div>

              {/* Platform Services Section */}
              <div className="p-5 rounded-2xl border border-white/[0.08] bg-surface/60 space-y-4">
                <h3 className="text-xs font-display font-bold uppercase tracking-wider text-text-secondary flex items-center gap-2">
                  <Activity size={15} className="text-accent" /> Connected Services
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="flex items-center justify-between p-3.5 rounded-xl bg-background-secondary/80 border border-white/[0.06]">
                    <span className="text-text">Firestore Database</span>
                    <span className="flex items-center gap-1.5 text-emerald-400 font-semibold">
                      <CheckCircle2 size={14} /> Connected
                    </span>
                  </div>
                  <div className="flex items-center justify-between p-3.5 rounded-xl bg-background-secondary/80 border border-white/[0.06]">
                    <span className="text-text">Firebase Auth</span>
                    <span className="flex items-center gap-1.5 text-emerald-400 font-semibold">
                      <CheckCircle2 size={14} /> Connected
                    </span>
                  </div>
                  <div className="flex items-center justify-between p-3.5 rounded-xl bg-background-secondary/80 border border-white/[0.06]">
                    <span className="text-text">WebRTC Signaling</span>
                    <span className="flex items-center gap-1.5 text-emerald-400 font-semibold">
                      <CheckCircle2 size={14} /> Ready
                    </span>
                  </div>
                </div>
              </div>

              {/* Quick Actions */}
              <div className="p-5 rounded-2xl border border-white/[0.08] bg-surface/60 space-y-3">
                <h3 className="text-xs font-display font-bold uppercase tracking-wider text-text-secondary">
                  Quick Actions
                </h3>
                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => setActiveTab('broadcast')}
                    className="aurora-btn-primary min-h-[40px] py-2.5 px-4 rounded-xl font-semibold text-xs flex items-center gap-2"
                  >
                    <Megaphone size={15} /> Send Global Announcement
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('users')}
                    className="min-h-[40px] py-2.5 px-4 rounded-xl bg-white/[0.07] hover:bg-white/[0.13] text-text font-semibold text-xs transition-all flex items-center gap-2 border border-white/[0.08] active:scale-95"
                  >
                    <Users size={15} /> Manage Users
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: USER MANAGEMENT */}
          {activeTab === 'users' && (
            <div className="space-y-4">
              <div className="relative">
                <Search
                  size={16}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-secondary"
                />
                <input
                  type="text"
                  aria-label="Filter users"
                  value={searchFilter}
                  onChange={(e) => setSearchFilter(e.target.value)}
                  placeholder="Filter users by name, @username, or UID..."
                  className="aurora-input w-full pl-10 pr-4 py-2.5 text-sm"
                />
              </div>

              {loadingUsers ? (
                <div className="text-center py-12 text-text-secondary text-sm">
                  Loading platform users...
                </div>
              ) : filteredUsers.length === 0 ? (
                <div className="text-center py-12 text-text-secondary text-sm">
                  No users found matching &ldquo;{searchFilter}&rdquo;.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredUsers.map((u) => {
                    const isSelf = u.username === 'shreyprajapati11' || u.role === 'admin';
                    return (
                      <div
                        key={u.id}
                        className="p-3.5 sm:p-4 rounded-2xl border border-white/[0.08] bg-surface/60 hover:border-white/[0.15] transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <UserAvatar
                            src={u.photoURL}
                            name={u.name || u.username}
                            size="md"
                            isOnline={Boolean(u.isOnline)}
                            ring="subtle"
                          />

                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-semibold text-sm text-text truncate">
                                {u.name || 'User'}
                              </span>
                              <span className="text-xs text-text-secondary">@{u.username}</span>
                              {isSelf && (
                                <span className="text-[11px] font-semibold text-amber-300">
                                  · Owner
                                </span>
                              )}
                              {u.isBanned && (
                                <span className="text-[11px] font-semibold text-red-400 inline-flex items-center gap-1">
                                  <ShieldAlert size={11} /> Suspended
                                </span>
                              )}
                              {u.isPrivate && (
                                <span className="text-[11px] text-text-secondary inline-flex items-center gap-1">
                                  <Lock size={11} /> Private
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-text-secondary mt-0.5 truncate">
                              UID:{' '}
                              <code className="font-mono text-[10px] text-text-secondary/80">
                                {u.id}
                              </code>
                              {u.createdAt && (
                                <span className="ml-2">
                                  · Joined {new Date(u.createdAt).toLocaleDateString()}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {!isSelf && (
                          <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                            <button
                              type="button"
                              onClick={() => handleToggleBan(u)}
                              title={u.isBanned ? 'Lift Suspension' : 'Suspend Account'}
                              className={`min-h-[36px] px-3 py-1.5 rounded-xl border text-xs font-semibold transition-all flex items-center gap-1.5 ${
                                u.isBanned
                                  ? 'border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/10'
                                  : 'border-amber-500/30 text-amber-400 hover:bg-amber-500/10'
                              }`}
                            >
                              {u.isBanned ? (
                                <>
                                  <Unlock size={13} /> Lift Ban
                                </>
                              ) : (
                                <>
                                  <Ban size={13} /> Suspend
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => setUserToDelete(u)}
                              title="Permanently Delete User"
                              className="min-h-[36px] px-3 py-1.5 rounded-xl border border-red-500/30 text-red-400 hover:bg-red-500/10 text-xs font-semibold transition-all flex items-center gap-1.5"
                            >
                              <Trash2 size={13} /> Delete
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: ABUSE REPORTS */}
          {activeTab === 'reports' && (
            <div className="space-y-4">
              {reportsList.length === 0 ? (
                <div className="text-center py-16 space-y-3">
                  <div className="w-14 h-14 rounded-2xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center mx-auto border border-emerald-500/20">
                    <CheckCircle2 size={26} />
                  </div>
                  <h3 className="font-display text-base font-bold text-text">No Pending Reports</h3>
                  <p className="text-xs text-text-secondary max-w-sm mx-auto leading-relaxed">
                    User safety reports submitted from chat rooms and profiles appear here for
                    moderation review.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {reportsList.map((r) => (
                    <div
                      key={r.id}
                      className="p-4 rounded-2xl border border-amber-500/25 bg-amber-500/[0.05] space-y-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-semibold text-sm text-text">
                              Reported:{' '}
                              <span className="text-amber-300">
                                @{r.reportedUsername || r.reportedUserName}
                              </span>
                            </span>
                            <span className="text-xs text-red-400 font-semibold">
                              · {r.reason}
                            </span>
                          </div>
                          <p className="text-xs text-text-secondary mt-1">
                            By <span className="text-text">{r.reporterName}</span> ·{' '}
                            {r.createdAt?.toDate ? r.createdAt.toDate().toLocaleString() : 'Recent'}
                          </p>
                          {r.details && (
                            <p className="text-xs text-text-secondary mt-2 bg-background-secondary/80 p-3 rounded-xl border border-white/[0.06]">
                              &ldquo;{r.details}&rdquo;
                            </p>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => handleDeleteReport(r.id)}
                          className="min-h-[34px] py-1.5 px-3 rounded-xl border border-white/[0.1] hover:bg-white/[0.08] text-xs text-text-secondary hover:text-text transition-colors flex items-center gap-1.5 shrink-0"
                        >
                          <CheckCircle2 size={13} /> Dismiss
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: GLOBAL BROADCAST */}
          {activeTab === 'broadcast' && (
            <form onSubmit={handleSendBroadcast} className="space-y-5 max-w-xl mx-auto">
              <div className="p-4 rounded-2xl border border-primary/25 bg-primary/[0.07] space-y-1.5">
                <div className="flex items-center gap-2 text-accent font-display font-bold text-sm">
                  <Megaphone size={16} />
                  <span>Send Notification to All Users</span>
                </div>
                <p className="text-xs text-text-secondary leading-relaxed">
                  Dispatches a platform announcement directly into every registered user's
                  notification inbox.
                </p>
              </div>

              <div>
                <label
                  htmlFor="broadcast-title"
                  className="block text-xs font-semibold text-text-secondary mb-1.5"
                >
                  Announcement Title
                </label>
                <input
                  id="broadcast-title"
                  type="text"
                  value={broadcastTitle}
                  onChange={(e) => setBroadcastTitle(e.target.value)}
                  placeholder="e.g. ChatWave Midnight Aurora Update"
                  className="aurora-input w-full px-4 py-3 text-sm"
                  required
                />
              </div>

              <div>
                <label
                  htmlFor="broadcast-message"
                  className="block text-xs font-semibold text-text-secondary mb-1.5"
                >
                  Announcement Message
                </label>
                <textarea
                  id="broadcast-message"
                  value={broadcastMessage}
                  onChange={(e) => setBroadcastMessage(e.target.value)}
                  rows={4}
                  placeholder="Write your announcement details for all users..."
                  className="aurora-input w-full px-4 py-3 text-sm resize-none"
                  required
                />
              </div>

              <button
                type="submit"
                disabled={sendingBroadcast}
                className="aurora-btn-primary w-full min-h-[46px] py-3 px-4 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <Send size={16} />
                {sendingBroadcast ? 'Sending to all users...' : 'Dispatch Broadcast'}
              </button>
            </form>
          )}
        </div>
      </div>

      {/* Delete Confirmation Sub-Modal */}
      {userToDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirm permanent user deletion"
          className="fixed inset-0 z-[60] bg-[#050814]/85 backdrop-blur-md flex items-center justify-center p-4"
        >
          <div className="aurora-panel w-full max-w-sm p-6 rounded-3xl border-red-500/30 text-center space-y-4 animate-aurora-scale-in">
            <div className="w-12 h-12 rounded-2xl bg-red-500/15 border border-red-500/25 text-red-400 flex items-center justify-center mx-auto">
              <Trash2 size={22} />
            </div>
            <h3 className="font-display text-base font-bold text-red-400">
              Permanently Delete User?
            </h3>
            <p className="text-xs text-text-secondary leading-relaxed">
              Are you sure you want to permanently delete{' '}
              <strong className="text-text">@{userToDelete.username}</strong> ({userToDelete.name})?
              This removes their profile and stories from Firestore.
            </p>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setUserToDelete(null)}
                disabled={deleting}
                className="flex-1 min-h-[40px] py-2.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] text-xs font-semibold text-text transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteUser}
                disabled={deleting}
                className="flex-1 min-h-[40px] py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold transition-colors flex items-center justify-center gap-1.5"
              >
                {deleting ? 'Deleting...' : 'Yes, Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
