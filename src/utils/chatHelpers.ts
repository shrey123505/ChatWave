export interface ChatMessageLite {
  id: string;
  senderId: string;
  senderName: string;
  text?: string;
  imageUrl?: string;
  audioUrl?: string;
  duration?: number;
  type?: 'text' | 'image' | 'audio';
  createdAt?: any;
}

export interface ExtractedLink {
  id: string;
  url: string;
  domain: string;
  senderName: string;
  messageText: string;
}

export interface ThemePreset {
  id: string;
  name: string;
  subtitle: string;
  preview: string;
  bg: string;
  accent: string;
}

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'theme-default',
    name: 'Midnight Aurora',
    subtitle: 'Deep Space Navy & Electric Violet',
    preview: 'from-[#40D9FF] via-[#328BFF] to-[#7957FF]',
    bg: '#070B18',
    accent: '#7957FF',
  },
  {
    id: 'theme-aurora',
    name: 'Northern Teal',
    subtitle: 'Arctic Cyan & Emerald Glow',
    preview: 'from-cyan-400 to-emerald-400',
    bg: '#050E13',
    accent: '#06B6D4',
  },
  {
    id: 'theme-blue',
    name: 'Oceanic Sapphire',
    subtitle: 'Abyssal Navy & Sky Blue',
    preview: 'from-blue-500 to-sky-400',
    bg: '#060C1A',
    accent: '#3B82F6',
  },
  {
    id: 'theme-rose',
    name: 'Nebula Crimson',
    subtitle: 'Velvet Wine & Coral Rose',
    preview: 'from-rose-500 to-orange-400',
    bg: '#10070D',
    accent: '#F43F5E',
  },
  {
    id: 'theme-emerald',
    name: 'Emerald Canopy',
    subtitle: 'Dark Pine & Mint Glow',
    preview: 'from-emerald-500 to-teal-300',
    bg: '#05100C',
    accent: '#10B981',
  },
  {
    id: 'theme-amoled',
    name: 'Obsidian Gold',
    subtitle: 'Pure Black & Warm Amber',
    preview: 'from-amber-500 to-yellow-300',
    bg: '#000000',
    accent: '#F59E0B',
  },
];

const URL_REGEX = /https?:\/\/[^\s<>"{}|\\^`[\]]+/gi;

export function extractLinksFromMessages(messages: ChatMessageLite[]): ExtractedLink[] {
  const seen = new Set<string>();
  const results: ExtractedLink[] = [];

  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i];
    if (!msg.text) continue;
    const matches = msg.text.match(URL_REGEX);
    if (!matches) continue;

    for (const rawUrl of matches) {
      const cleaned = rawUrl.replace(/[.,!?;:)]+$/, '');
      if (seen.has(cleaned)) continue;
      try {
        const parsed = new URL(cleaned);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') continue;
        seen.add(cleaned);
        results.push({
          id: `${msg.id}-${results.length}`,
          url: parsed.href,
          domain: parsed.hostname.replace(/^www\./, ''),
          senderName: msg.senderName || 'User',
          messageText: msg.text,
        });
      } catch {
        // Ignore malformed URLs
      }
    }
  }

  return results;
}

export function extractSharedMedia(messages: ChatMessageLite[]) {
  const photos = messages
    .filter((m) => m.type === 'image' && Boolean(m.imageUrl))
    .slice()
    .reverse();

  const voiceNotes = messages
    .filter((m) => m.type === 'audio' && Boolean(m.audioUrl))
    .slice()
    .reverse();

  const links = extractLinksFromMessages(messages);

  return { photos, voiceNotes, links };
}

export function formatRelativeTime(ts?: number, nowMs = Date.now()): string {
  if (!ts || Number.isNaN(ts)) return '';
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 60) return 'Now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour}h`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay === 1) return 'Yesterday';
  if (diffDay < 7) return `${diffDay}d`;
  return new Date(ts).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function formatCallDuration(totalSecs: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(totalSecs) ? totalSecs : 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins < 10 ? '0' : ''}${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

export function sanitizeUsername(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^@/, '')
    .split('@')[0]
    .replace(/[^a-z0-9_.]/g, '');
}
