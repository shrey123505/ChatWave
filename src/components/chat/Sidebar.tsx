import { useState, useEffect, useRef } from 'react';
import {
  collection,
  query,
  getDocs,
  limit,
  onSnapshot,
  doc,
  getDoc,
} from 'firebase/firestore';
import { db } from '../../lib/firebase';
import {
  Search,
  Lock,
  MessageSquare,
  Camera,
  Mic,
  ScanLine,
  UserPlus,
  X,
  Compass,
} from 'lucide-react';
import { useAuthStore } from '../../store/useAuthStore';
import { formatRelativeTime } from '../../utils/chatHelpers';
import UserAvatar from '../ui/UserAvatar';

export interface ConversationItem {
  peerUid: string;
  peerName: string;
  peerUsername?: string;
  peerPhotoURL?: string;
  isPrivate?: boolean;
  lastMessage?: string;
  lastMessageType?: 'text' | 'image' | 'audio';
  lastMessageTime?: number;
  unread?: boolean;
  isOnline?: boolean;
}

export default function Sidebar({
  onSelectUser,
  onSelectChat,
  onOpenScanner,
  activeChatUid,
  mode = 'chats',
  onUnreadCountChange,
}: {
  onSelectUser: (user: any) => void;
  onSelectChat?: (user: any) => void;
  onOpenScanner?: () => void;
  activeChatUid?: string | null;
  mode?: 'all' | 'chats' | 'search';
  onUnreadCountChange?: (count: number) => void;
}) {
  const { user } = useAuthStore();
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'unread' | 'online'>('all');
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [followingUsers, setFollowingUsers] = useState<any[]>([]);
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searching, setSearching] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // 1. Real-time Listener for Active Conversations
  useEffect(() => {
    if (!user?.uid) return;
    setLoading(true);

    const convCol = collection(db, 'users', user.uid, 'conversations');
    const unsub = onSnapshot(
      convCol,
      (snap) => {
        const list: ConversationItem[] = snap.docs.map((d) => ({
          peerUid: d.id,
          ...d.data(),
        })) as ConversationItem[];

        list.sort((a, b) => (b.lastMessageTime || 0) - (a.lastMessageTime || 0));
        setConversations(list);
        onUnreadCountChange?.(list.filter((c) => c.unread).length);
        setLoading(false);
      },
      (err) => {
        console.warn('Conversations listener error:', err);
        setLoading(false);
      },
    );

    return () => unsub();
  }, [user?.uid, onUnreadCountChange]);

  // 2. Fetch Followed Users (Contacts who haven't been messaged yet)
  useEffect(() => {
    if (!user?.uid) return;

    const followingCol = collection(db, 'users', user.uid, 'following');
    const unsub = onSnapshot(followingCol, async (snap) => {
      const uids = snap.docs.map((d) => d.id);
      if (uids.length === 0) {
        setFollowingUsers([]);
        return;
      }

      const usersData: any[] = [];
      for (const targetUid of uids.slice(0, 15)) {
        try {
          const userDoc = await getDoc(doc(db, 'users', targetUid));
          if (userDoc.exists()) {
            usersData.push({ uid: userDoc.id, ...userDoc.data() });
          }
        } catch {
          // Ignore individual read error
        }
      }
      setFollowingUsers(usersData);
    });

    return () => unsub();
  }, [user?.uid]);

  // 3. Search Users in Real-Time by @username or Name
  useEffect(() => {
    const term = searchQuery.trim().toLowerCase().replace(/^@/, '');
    if (!term) {
      setSearchResults([]);
      setSearching(false);
      return;
    }

    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const snap = await getDocs(query(collection(db, 'users'), limit(50)));
        const matches = snap.docs
          .map((d) => ({ uid: d.id, ...d.data() }))
          .filter((u: any) => {
            if (u.uid === user?.uid) return false;
            const uname = (u.username || '').toLowerCase();
            const name = (u.name || '').toLowerCase();
            return uname.includes(term) || name.includes(term);
          });
        setSearchResults(matches);
      } catch (e) {
        console.error('User search failed:', e);
      } finally {
        setSearching(false);
      }
    }, 200);

    return () => clearTimeout(timer);
  }, [searchQuery, user?.uid]);

  const handleOpenUser = (targetUser: any) => {
    if (onSelectChat) {
      onSelectChat(targetUser);
    } else {
      onSelectUser(targetUser);
    }
  };

  const hasSearch = searchQuery.trim().length > 0;
  const isSearchMode = mode === 'search';

  const filteredConversations = conversations.filter((c) => {
    if (filterType === 'unread') return !!c.unread;
    if (filterType === 'online') return !!c.isOnline;
    return true;
  });

  const unreadCount = conversations.filter((c) => c.unread).length;
  const onlineCount = conversations.filter((c) => c.isOnline).length;

  return (
    <div className="flex flex-col h-full bg-transparent">
      {/* Search Bar & Interactive Filter Bar */}
      <div className="px-3.5 pt-3 pb-2.5 space-y-2.5 flex-shrink-0">
        <div className="relative">
          <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-text-secondary">
            <Search size={15} />
          </div>
          <input
            ref={searchInputRef}
            type="text"
            aria-label={isSearchMode ? 'Search people by name or username' : 'Search chats or people'}
            placeholder={isSearchMode ? 'Search people by @username or name...' : 'Search chats or @username...'}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            autoFocus={isSearchMode}
            className="aurora-input w-full min-h-[40px] pl-10 pr-9 py-2 rounded-xl text-sm"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute inset-y-0 right-0 px-3 flex items-center text-text-secondary hover:text-text transition-colors"
            >
              <X size={15} />
            </button>
          )}
        </div>

        {/* Interactive Filter Tabs (All / Unread / Online) */}
        {!hasSearch && !isSearchMode && conversations.length > 0 && (
          <div
            role="tablist"
            aria-label="Filter conversations"
            className="flex items-center gap-1.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={filterType === 'all'}
              onClick={() => setFilterType('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-display font-semibold transition-all duration-150 whitespace-nowrap shrink-0 ${
                filterType === 'all'
                  ? 'aurora-gradient-bg text-white shadow-aurora-sm'
                  : 'bg-white/[0.04] hover:bg-white/[0.08] text-text-secondary hover:text-text'
              }`}
            >
              All
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filterType === 'unread'}
              onClick={() => setFilterType('unread')}
              className={`px-3 py-1.5 rounded-lg text-xs font-display font-semibold transition-all duration-150 flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                filterType === 'unread'
                  ? 'aurora-gradient-bg text-white shadow-aurora-sm'
                  : 'bg-white/[0.04] hover:bg-white/[0.08] text-text-secondary hover:text-text'
              }`}
            >
              <span>Unread</span>
              {unreadCount > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono tabular-nums leading-none font-bold ${
                    filterType === 'unread'
                      ? 'bg-white/20 text-white'
                      : 'bg-primary/25 text-text'
                  }`}
                >
                  {unreadCount}
                </span>
              )}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filterType === 'online'}
              onClick={() => setFilterType('online')}
              className={`px-3 py-1.5 rounded-lg text-xs font-display font-semibold transition-all duration-150 flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                filterType === 'online'
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                  : 'bg-white/[0.04] hover:bg-white/[0.08] text-text-secondary hover:text-text border border-transparent'
              }`}
            >
              <span>Online</span>
              {onlineCount > 0 && (
                <span className="font-mono tabular-nums text-[10px] opacity-80">
                  {onlineCount}
                </span>
              )}
            </button>
          </div>
        )}
      </div>

      {/* Scrollable Workspace List */}
      <div className="flex-1 overflow-y-auto px-2.5 pb-3 space-y-1">
        {/* CASE 1: ACTIVE SEARCH RESULTS */}
        {hasSearch ? (
          <div className="space-y-1">
            <div className="px-2 py-1.5 flex items-center justify-between text-xs text-text-secondary">
              <span className="font-display font-semibold text-text">Directory Results</span>
              <span className="font-mono tabular-nums text-[11px]">
                {searchResults.length} found
              </span>
            </div>

            {searching ? (
              <div className="space-y-2 px-1 py-2">
                {[0, 1, 2].map((idx) => (
                  <div
                    key={idx}
                    className="flex items-center gap-3 p-3 rounded-2xl bg-white/[0.03] animate-pulse"
                  >
                    <div className="w-11 h-11 rounded-full bg-white/[0.08] shrink-0" />
                    <div className="flex-1 space-y-2">
                      <div className="h-3.5 w-28 rounded bg-white/[0.08]" />
                      <div className="h-2.5 w-20 rounded bg-white/[0.05]" />
                    </div>
                  </div>
                ))}
              </div>
            ) : searchResults.length === 0 ? (
              <div className="text-center px-6 py-10 text-text-secondary space-y-2">
                <div className="w-12 h-12 rounded-2xl bg-surface border border-white/[0.08] flex items-center justify-center mx-auto text-primary">
                  <UserPlus size={22} />
                </div>
                <p className="font-display font-semibold text-sm text-text">No user found</p>
                <p className="text-xs leading-relaxed">
                  No account matching &ldquo;@{searchQuery.trim().replace(/^@/, '')}&rdquo;. Check spelling or scan their QR code.
                </p>
              </div>
            ) : (
              searchResults.map((u) => (
                <button
                  key={u.uid}
                  type="button"
                  onClick={() => handleOpenUser(u)}
                  className="w-full min-h-[64px] flex items-center gap-3 px-3 py-2.5 rounded-2xl hover:bg-white/[0.06] active:bg-white/[0.09] transition-all duration-150 text-left group"
                >
                  <UserAvatar src={u.photoURL} name={u.name} size="md" isOnline={u.isOnline} />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-display font-semibold text-sm text-text truncate group-hover:text-primary transition-colors">
                        {u.name || 'User'}
                      </span>
                      {u.isPrivate && (
                        <Lock size={12} className="text-text-secondary shrink-0" aria-label="Private account" />
                      )}
                    </div>
                    <p className="text-xs text-text-secondary truncate">
                      @{u.username || 'unknown'}
                    </p>
                  </div>
                  <span className="text-xs px-3 py-1.5 rounded-xl bg-primary/15 text-primary font-display font-semibold group-hover:bg-primary group-hover:text-white transition-all shrink-0">
                    Chat
                  </span>
                </button>
              ))
            )}
          </div>
        ) : isSearchMode ? (
          /* CASE 2: EXPLORE / DISCOVERY VIEW */
          <div className="flex flex-col items-center justify-center px-5 py-10 text-center space-y-5">
            <div className="w-14 h-14 rounded-2xl bg-surface border border-white/[0.09] flex items-center justify-center text-accent shadow-aurora-sm">
              <Compass size={26} />
            </div>
            <div className="space-y-1.5 max-w-xs">
              <h3 className="font-display font-bold text-text text-base">
                Explore ChatWave
              </h3>
              <p className="text-xs text-text-secondary leading-relaxed">
                Search by <span className="text-text font-medium">@username</span> or full name above to start messaging or calling immediately.
              </p>
            </div>
            {onOpenScanner && (
              <button
                type="button"
                onClick={onOpenScanner}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-surface hover:bg-surface-elevated border border-white/[0.1] text-text text-xs font-display font-semibold transition-all active:scale-[0.98] inline-flex items-center gap-2"
              >
                <ScanLine size={15} className="text-accent" />
                <span>Scan Friend&apos;s QR Code</span>
              </button>
            )}

            {followingUsers.length > 0 && (
              <div className="w-full pt-5 mt-2 border-t border-white/[0.07] text-left space-y-2">
                <p className="px-1 text-xs font-display font-semibold text-text-secondary">
                  People you follow
                </p>
                <div className="space-y-1">
                  {followingUsers.map((fu) => (
                    <button
                      key={fu.uid}
                      type="button"
                      onClick={() => handleOpenUser(fu)}
                      className="w-full min-h-[56px] flex items-center gap-3 px-2.5 py-2 rounded-xl hover:bg-white/[0.06] transition-colors text-left"
                    >
                      <UserAvatar src={fu.photoURL} name={fu.name} size="sm" isOnline={fu.isOnline} />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-display font-semibold text-text truncate">{fu.name}</p>
                        <p className="text-xs text-text-secondary truncate">@{fu.username}</p>
                      </div>
                      <span className="text-xs font-display font-semibold text-primary">Message</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          /* CASE 3: DIRECT MESSAGES LIST */
          <div className="space-y-1">
            {loading ? (
              <div className="space-y-1.5 px-1 py-1">
                {[0, 1, 2, 3, 4].map((idx) => (
                  <div
                    key={idx}
                    className="flex items-center gap-3 p-3 rounded-2xl bg-white/[0.025] animate-pulse"
                  >
                    <div className="w-11 h-11 rounded-full bg-white/[0.08] shrink-0" />
                    <div className="flex-1 space-y-2">
                      <div className="flex justify-between">
                        <div className="h-3.5 w-28 rounded bg-white/[0.08]" />
                        <div className="h-2.5 w-10 rounded bg-white/[0.06]" />
                      </div>
                      <div className="h-3 w-40 rounded bg-white/[0.05]" />
                    </div>
                  </div>
                ))}
              </div>
            ) : filteredConversations.length === 0 ? (
              <div className="p-6 my-2 mx-1 rounded-2xl bg-surface/65 border border-white/[0.07] text-center space-y-3.5">
                <div className="w-12 h-12 rounded-2xl bg-primary/15 border border-primary/25 text-primary flex items-center justify-center mx-auto">
                  <MessageSquare size={22} />
                </div>
                <div className="space-y-1">
                  <h4 className="font-display font-bold text-text text-sm">
                    {filterType !== 'all' ? `No ${filterType} conversations` : 'No conversations yet'}
                  </h4>
                  <p className="text-xs text-text-secondary leading-relaxed">
                    {filterType !== 'all'
                      ? 'Switch back to All to see your full conversation list.'
                      : 'Search by @username or scan a QR code to start your first conversation.'}
                  </p>
                </div>
                {filterType !== 'all' ? (
                  <button
                    type="button"
                    onClick={() => setFilterType('all')}
                    className="aurora-btn-primary px-4 py-2 rounded-xl text-xs"
                  >
                    Show All Chats
                  </button>
                ) : (
                  <div className="pt-1 flex flex-col sm:flex-row items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => searchInputRef.current?.focus()}
                      className="aurora-btn-primary w-full sm:w-auto min-h-[40px] px-4 py-2 rounded-xl text-xs inline-flex items-center justify-center gap-1.5"
                    >
                      <Search size={14} />
                      <span>Find People</span>
                    </button>
                    {onOpenScanner && (
                      <button
                        type="button"
                        onClick={onOpenScanner}
                        className="w-full sm:w-auto min-h-[40px] px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.09] text-text text-xs font-display font-semibold transition-colors inline-flex items-center justify-center gap-1.5"
                      >
                        <ScanLine size={14} className="text-accent" />
                        <span>Scan QR</span>
                      </button>
                    )}
                  </div>
                )}

                {followingUsers.length > 0 && filterType === 'all' && (
                  <div className="pt-4 border-t border-white/[0.07] text-left space-y-1.5">
                    <p className="text-xs font-display font-semibold text-text-secondary">
                      Contacts you follow
                    </p>
                    <div className="space-y-1">
                      {followingUsers.map((fu) => (
                        <button
                          key={fu.uid}
                          type="button"
                          onClick={() => handleOpenUser(fu)}
                          className="w-full min-h-[48px] flex items-center gap-2.5 p-2 rounded-xl hover:bg-white/[0.06] transition-colors text-left"
                        >
                          <UserAvatar src={fu.photoURL} name={fu.name} size="xs" isOnline={fu.isOnline} />
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-display font-semibold text-text truncate">{fu.name}</p>
                            <p className="text-[11px] text-text-secondary truncate">@{fu.username}</p>
                          </div>
                          <span className="text-xs font-semibold text-primary">Chat</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-1">
                {filteredConversations.map((conv) => {
                  const isActive = activeChatUid === conv.peerUid;
                  const targetUser = {
                    uid: conv.peerUid,
                    name: conv.peerName,
                    username: conv.peerUsername,
                    photoURL: conv.peerPhotoURL,
                    isPrivate: conv.isPrivate,
                  };

                  return (
                    <button
                      key={conv.peerUid}
                      type="button"
                      onClick={() => handleOpenUser(targetUser)}
                      className={`w-full min-h-[66px] flex items-center gap-3 px-3 py-2.5 rounded-2xl transition-all duration-150 text-left group border ${
                        isActive
                          ? 'bg-surface-elevated/95 border-primary/35 shadow-aurora-sm'
                          : 'hover:bg-white/[0.05] active:bg-white/[0.08] border-transparent'
                      }`}
                    >
                      <UserAvatar
                        src={conv.peerPhotoURL}
                        name={conv.peerName}
                        size="md"
                        isOnline={conv.isOnline}
                        ring={isActive ? 'primary' : 'subtle'}
                      />

                      <div className="flex-1 min-w-0">
                        <div className="flex justify-between items-baseline gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`font-display font-semibold truncate text-sm transition-colors ${
                                isActive ? 'text-text' : 'text-text group-hover:text-white'
                              }`}
                            >
                              {conv.peerName || 'User'}
                            </span>
                            {conv.isPrivate && (
                              <Lock
                                size={11}
                                className="text-text-secondary shrink-0"
                                aria-label="Private account"
                              />
                            )}
                          </div>
                          <span
                            className={`text-[11px] font-mono tabular-nums shrink-0 ${
                              conv.unread ? 'text-accent font-semibold' : 'text-text-secondary'
                            }`}
                          >
                            {formatRelativeTime(conv.lastMessageTime)}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2 mt-1">
                          <p
                            className={`text-xs truncate flex items-center gap-1.5 ${
                              conv.unread ? 'text-text font-medium' : 'text-text-secondary'
                            }`}
                          >
                            {conv.lastMessageType === 'image' && (
                              <Camera size={13} className="text-accent shrink-0" />
                            )}
                            {conv.lastMessageType === 'audio' && (
                              <Mic size={13} className="text-primary shrink-0" />
                            )}
                            <span className="truncate">{conv.lastMessage || 'Start chatting'}</span>
                          </p>
                          {conv.unread && (
                            <span
                              aria-label="Unread message"
                              className="w-2.5 h-2.5 rounded-full aurora-gradient-bg shrink-0 shadow-aurora-sm"
                            />
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
