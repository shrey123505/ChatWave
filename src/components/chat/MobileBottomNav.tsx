import { MessageSquare, Compass, ScanLine, UserCircle, Bell } from 'lucide-react';
import { useAuthStore } from '../../store/useAuthStore';

export type MobileTab = 'chats' | 'search' | 'profile';

export default function MobileBottomNav({
  activeTab,
  onTabChange,
  onOpenScanner,
  onOpenNotifications,
  unreadNotifCount = 0,
  unreadChatCount = 0,
}: {
  activeTab: MobileTab;
  onTabChange: (tab: MobileTab) => void;
  onOpenScanner: () => void;
  onOpenNotifications?: () => void;
  unreadNotifCount?: number;
  unreadChatCount?: number;
}) {
  const { user, userProfile } = useAuthStore();
  const avatarUrl = userProfile?.photoURL || user?.photoURL;

  return (
    <nav
      aria-label="Mobile navigation"
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-background-secondary/95 backdrop-blur-2xl border-t border-white/[0.08] px-2 pt-1.5 pb-safe shadow-panel"
    >
      <div className="grid grid-cols-5 items-center max-w-md mx-auto">
        {/* Chats Tab */}
        <button
          type="button"
          onClick={() => onTabChange('chats')}
          aria-current={activeTab === 'chats' ? 'page' : undefined}
          className={`min-h-[46px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors ${
            activeTab === 'chats' ? 'text-accent' : 'text-text-secondary hover:text-text'
          }`}
        >
          <div className="relative">
            <MessageSquare
              size={20}
              className={activeTab === 'chats' ? 'stroke-[2.3]' : 'stroke-[1.8]'}
            />
            {unreadChatCount > 0 && (
              <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 rounded-full aurora-gradient-bg text-white text-[9px] font-mono tabular-nums font-bold flex items-center justify-center">
                {unreadChatCount > 9 ? '9+' : unreadChatCount}
              </span>
            )}
          </div>
          <span className="text-[10px] font-display font-semibold tracking-tight">Chats</span>
        </button>

        {/* Explore Tab */}
        <button
          type="button"
          onClick={() => onTabChange('search')}
          aria-current={activeTab === 'search' ? 'page' : undefined}
          className={`min-h-[46px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors ${
            activeTab === 'search' ? 'text-accent' : 'text-text-secondary hover:text-text'
          }`}
        >
          <Compass
            size={20}
            className={activeTab === 'search' ? 'stroke-[2.3]' : 'stroke-[1.8]'}
          />
          <span className="text-[10px] font-display font-semibold tracking-tight">Explore</span>
        </button>

        {/* Center QR Scanner Action */}
        <div className="flex justify-center">
          <button
            type="button"
            onClick={onOpenScanner}
            aria-label="Scan QR code"
            className="min-h-[44px] min-w-[44px] w-11 h-11 rounded-2xl aurora-gradient-bg text-white flex items-center justify-center shadow-aurora-sm active:scale-95 transition-transform"
          >
            <ScanLine size={20} className="stroke-[2.2]" />
          </button>
        </div>

        {/* Notifications Action */}
        <button
          type="button"
          onClick={onOpenNotifications}
          aria-label="Open notifications"
          className="min-h-[46px] flex flex-col items-center justify-center gap-0.5 rounded-xl text-text-secondary hover:text-text transition-colors"
        >
          <div className="relative">
            <Bell size={20} className="stroke-[1.8]" />
            {unreadNotifCount > 0 && (
              <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-white text-[9px] font-mono tabular-nums font-bold flex items-center justify-center">
                {unreadNotifCount > 9 ? '9+' : unreadNotifCount}
              </span>
            )}
          </div>
          <span className="text-[10px] font-display font-semibold tracking-tight">Alerts</span>
        </button>

        {/* Profile Tab */}
        <button
          type="button"
          onClick={() => onTabChange('profile')}
          aria-current={activeTab === 'profile' ? 'page' : undefined}
          className={`min-h-[46px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors ${
            activeTab === 'profile' ? 'text-accent' : 'text-text-secondary hover:text-text'
          }`}
        >
          {avatarUrl ? (
            <div
              className={`w-5 h-5 rounded-full overflow-hidden border ${
                activeTab === 'profile'
                  ? 'border-accent ring-2 ring-primary/40'
                  : 'border-white/20'
              }`}
            >
              <img
                src={avatarUrl}
                alt="Your profile"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
          ) : (
            <UserCircle
              size={20}
              className={activeTab === 'profile' ? 'stroke-[2.3]' : 'stroke-[1.8]'}
            />
          )}
          <span className="text-[10px] font-display font-semibold tracking-tight">Profile</span>
        </button>
      </div>
    </nav>
  );
}
