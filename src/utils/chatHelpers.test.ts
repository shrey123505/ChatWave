import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractLinksFromMessages,
  extractSharedMedia,
  formatRelativeTime,
  formatCallDuration,
  sanitizeUsername,
  THEME_PRESETS,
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
