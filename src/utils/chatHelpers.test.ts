import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractLinksFromMessages,
  extractSharedMedia,
  formatRelativeTime,
  formatCallDuration,
  sanitizeUsername,
  THEME_PRESETS,
  getThemeDocumentTitle,
  cleanPresenceLabel,
  isPresenceOnline,
  countUnreadNotifications,
  getEffectiveConversationUnread,
  validateImageFile,
  resolveMobileBackAction,
  shouldAutoRemoveDeletedConversation,
  resolveLiveFollowCount,
  shouldCreateMissingProfile,
  mergeProfileUpdate,
} from './chatHelpers';

test('extractLinksFromMessages extracts valid deduplicated http/https links newest first', () => {
  const messages = [
    { id: '1', senderId: 'a', senderName: 'Maya', text: 'Check https://chatwave.app/docs! Also https://example.org/test.' },
    { id: '2', senderId: 'b', senderName: 'Shrey', text: 'Duplicate https://chatwave.app/docs and bad javascript:alert(1)' },
  ];

  const links = extractLinksFromMessages(messages);
  assert.equal(links.length, 2);
  assert.equal(links[0].url, 'https://chatwave.app/docs');
  assert.equal(links[0].domain, 'chatwave.app');
  assert.equal(links[1].url, 'https://example.org/test');
  assert.equal(links[1].domain, 'example.org');
});

test('extractSharedMedia separates photos, voice notes, and links cleanly', () => {
  const messages = [
    { id: '1', senderId: 'a', senderName: 'Maya', type: 'image' as const, imageUrl: 'data:image/png;base64,abc' },
    { id: '2', senderId: 'b', senderName: 'Shrey', type: 'audio' as const, audioUrl: 'data:audio/webm;base64,xyz' },
    { id: '3', senderId: 'a', senderName: 'Maya', type: 'text' as const, text: 'Visit https://vite.dev' },
  ];

  const media = extractSharedMedia(messages);
  assert.equal(media.photos.length, 1);
  assert.equal(media.voiceNotes.length, 1);
  assert.equal(media.links.length, 1);
  assert.equal(media.links[0].domain, 'vite.dev');
});

test('formatRelativeTime returns concise timestamps', () => {
  const now = 1_700_000_000_000;
  assert.equal(formatRelativeTime(now - 20_000, now), 'Now');
  assert.equal(formatRelativeTime(now - 5 * 60_000, now), '5m');
  assert.equal(formatRelativeTime(now - 3 * 3_600_000, now), '3h');
  assert.equal(formatRelativeTime(now - 25 * 3_600_000, now), 'Yesterday');
  assert.equal(formatRelativeTime(now - 4 * 86_400_000, now), '4d');
  assert.equal(formatRelativeTime(undefined, now), '');
});

test('formatCallDuration pads minutes and seconds', () => {
  assert.equal(formatCallDuration(0), '00:00');
  assert.equal(formatCallDuration(9), '00:09');
  assert.equal(formatCallDuration(65), '01:05');
  assert.equal(formatCallDuration(605), '10:05');
  assert.equal(formatCallDuration(-5), '00:00');
});

test('sanitizeUsername strips spaces, @ prefix, email domain, and invalid chars', () => {
  assert.equal(sanitizeUsername('  @Shrey_11! '), 'shrey_11');
  assert.equal(sanitizeUsername('Maya.Chen@gmail.com'), 'maya.chen');
});

test('THEME_PRESETS defines 6 themes starting with Midnight Aurora default', () => {
  assert.equal(THEME_PRESETS.length, 6);
  assert.equal(THEME_PRESETS[0].id, 'theme-default');
  assert.equal(THEME_PRESETS[0].name, 'Midnight Aurora');
});

test('getThemeDocumentTitle maps every theme preset to dynamic document title with fallback', () => {
  assert.equal(getThemeDocumentTitle('theme-default'), 'ChatWave — Midnight Aurora');
  assert.equal(getThemeDocumentTitle('theme-aurora'), 'ChatWave — Northern Teal');
  assert.equal(getThemeDocumentTitle('theme-blue'), 'ChatWave — Oceanic Sapphire');
  assert.equal(getThemeDocumentTitle('theme-rose'), 'ChatWave — Nebula Crimson');
  assert.equal(getThemeDocumentTitle('theme-emerald'), 'ChatWave — Emerald Canopy');
  assert.equal(getThemeDocumentTitle('theme-amoled'), 'ChatWave — Obsidian Gold');
  assert.equal(getThemeDocumentTitle('unknown-theme'), 'ChatWave — Midnight Aurora');
});

test('cleanPresenceLabel removes leading bullet character to prevent duplicate online dots', () => {
  assert.equal(cleanPresenceLabel('● Online'), 'Online');
  assert.equal(cleanPresenceLabel('Online'), 'Online');
  assert.equal(cleanPresenceLabel('Last seen 5m ago'), 'Last seen 5m ago');
  assert.equal(cleanPresenceLabel(''), '');
});

test('isPresenceOnline respects online status and hideLastSeen privacy toggle', () => {
  assert.equal(isPresenceOnline({ isOnline: true, hideLastSeen: false }), true);
  assert.equal(isPresenceOnline({ isOnline: true, hideLastSeen: true }), false);
  assert.equal(isPresenceOnline({ isOnline: false, hideLastSeen: false }), false);
  assert.equal(isPresenceOnline(null), false);
});

test('countUnreadNotifications counts unread and legacy notifications while excluding read ones', () => {
  assert.equal(
    countUnreadNotifications([
      { read: false },
      { read: true },
      {},
      { read: true },
    ]),
    2,
  );
  assert.equal(countUnreadNotifications([{ read: true }]), 0);
  assert.equal(countUnreadNotifications([]), 0);
});

test('getEffectiveConversationUnread clears unread immediately when conversation is active', () => {
  assert.equal(getEffectiveConversationUnread({ peerUid: 'u1', unread: true }, null), true);
  assert.equal(getEffectiveConversationUnread({ peerUid: 'u1', unread: true }, 'u2'), true);
  assert.equal(getEffectiveConversationUnread({ peerUid: 'u1', unread: true }, 'u1'), false);
  assert.equal(getEffectiveConversationUnread({ peerUid: 'u1', unread: false }, null), false);
});

test('validateImageFile accepts valid images and rejects non-images or oversized files', () => {
  assert.deepEqual(validateImageFile({ type: 'image/png', size: 1024 }), { valid: true });
  assert.deepEqual(validateImageFile({ type: 'image/jpeg', size: 500_000 }), { valid: true });
  assert.equal(validateImageFile({ type: 'application/pdf', size: 1024 }).valid, false);
  assert.equal(validateImageFile({ type: 'image/png', size: 20 * 1024 * 1024 }).valid, false);
  assert.equal(validateImageFile(null).valid, false);
});

test('resolveMobileBackAction dismisses topmost modal, then active chat, then non-chats tab', () => {
  assert.equal(
    resolveMobileBackAction({ showSettings: true, hasActiveChat: true, mobileTab: 'chats' }),
    'close-settings',
  );
  assert.equal(
    resolveMobileBackAction({ showAdminDashboard: true, showSettings: true, hasActiveChat: true }),
    'close-admin',
  );
  assert.equal(
    resolveMobileBackAction({ hasViewingProfile: true, hasActiveChat: true }),
    'close-viewing-profile',
  );
  assert.equal(
    resolveMobileBackAction({ hasActiveChat: true, mobileTab: 'search' }),
    'close-chat',
  );
  assert.equal(
    resolveMobileBackAction({ hasActiveChat: false, mobileTab: 'search' }),
    'go-chats-tab',
  );
  assert.equal(
    resolveMobileBackAction({ hasActiveChat: false, mobileTab: 'profile' }),
    'go-chats-tab',
  );
  assert.equal(
    resolveMobileBackAction({ hasActiveChat: false, mobileTab: 'chats' }),
    'none',
  );
});

test('shouldAutoRemoveDeletedConversation only removes on authoritative non-cache missing user doc', () => {
  assert.equal(shouldAutoRemoveDeletedConversation(false, false), true);
  assert.equal(shouldAutoRemoveDeletedConversation(false, true), false);
  assert.equal(shouldAutoRemoveDeletedConversation(true, false), false);
  assert.equal(shouldAutoRemoveDeletedConversation(true, true), false);
});

test('resolveLiveFollowCount prefers live subcollection count over stale cached zero', () => {
  assert.equal(resolveLiveFollowCount(5, 0), 5);
  assert.equal(resolveLiveFollowCount(0, 6), 0);
  assert.equal(resolveLiveFollowCount(null, 4), 4);
  assert.equal(resolveLiveFollowCount(undefined, undefined), 0);
  assert.equal(resolveLiveFollowCount(-2, 3), 3);
});

test('shouldCreateMissingProfile only creates a profile when server confirms absence', () => {
  assert.equal(shouldCreateMissingProfile(false, true), true);
  assert.equal(shouldCreateMissingProfile(true, true), false);
  assert.equal(shouldCreateMissingProfile(false, false), false);
  assert.equal(shouldCreateMissingProfile(true, false), false);
});

test('mergeProfileUpdate preserves untouched photoURL, username, and counters', () => {
  const existing = {
    uid: 'u1',
    name: 'Old Name',
    username: 'real_handle',
    photoURL: 'data:image/jpeg;base64,abc123',
    followersCount: 5,
    followingCount: 3,
    role: 'admin',
  };
  const merged = mergeProfileUpdate(existing, {
    name: 'New Name',
    bio: 'Updated bio',
    photoURL: undefined,
  });
  assert.equal(merged.name, 'New Name');
  assert.equal(merged.bio, 'Updated bio');
  assert.equal(merged.username, 'real_handle');
  assert.equal(merged.photoURL, 'data:image/jpeg;base64,abc123');
  assert.equal(merged.followersCount, 5);
  assert.equal(merged.role, 'admin');
});

