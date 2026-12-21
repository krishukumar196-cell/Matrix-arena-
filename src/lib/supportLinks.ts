export function extractTelegramHandle(raw: string | undefined | null): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';

  // Support t.me/username, https://t.me/username, telegram.me/username, or @username
  const urlMatch = trimmed.match(/^(?:https?:\/\/)?(?:t\.me|telegram\.me)\/([a-zA-Z0-9_]+)/i);
  const candidate = urlMatch ? urlMatch[1] : trimmed.replace(/^@+/, '');
  const clean = candidate.replace(/[^a-zA-Z0-9_]/g, '');
  return clean;
}

export function formatTelegramDisplay(raw: string | undefined | null): string {
  const handle = extractTelegramHandle(raw);
  return handle ? `@${handle}` : '';
}

export function buildTelegramUrl(raw: string | undefined | null): string | null {
  const handle = extractTelegramHandle(raw);
  if (!handle) return null;
  return `https://t.me/${handle}`;
}

export function extractWhatsappDigits(raw: string | undefined | null): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';

  // Extract digits from phone numbers or wa.me/919876543210 / api.whatsapp.com/send?phone=...
  const waMatch = trimmed.match(/(?:wa\.me\/|phone=)\+?([0-9]{8,15})/i);
  const rawDigits = (waMatch ? waMatch[1] : trimmed).replace(/\D/g, '');
  if (rawDigits.length < 8 || rawDigits.length > 15) return '';

  // Default 10-digit Indian mobile numbers to +91 for wa.me links
  if (rawDigits.length === 10 && /^[6-9]/.test(rawDigits)) {
    return `91${rawDigits}`;
  }
  return rawDigits;
}

export function formatWhatsappDisplay(raw: string | undefined | null): string {
  const digits = extractWhatsappDigits(raw);
  if (!digits) return '';
  if (digits.length === 12 && digits.startsWith('91')) {
    return `+91 ${digits.slice(2)}`;
  }
  return `+${digits}`;
}

export function buildWhatsappUrl(raw: string | undefined | null): string | null {
  const digits = extractWhatsappDigits(raw);
  if (!digits) return null;
  return `https://wa.me/${digits}`;
}

function parseSafeHttpsUrl(raw: string): URL | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^(javascript|data|vbscript|file):/i.test(trimmed)) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function buildYoutubeUrl(raw: string | undefined | null): string | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;
  if (/^(javascript|data|vbscript|file):/i.test(trimmed)) return null;

  if (/^(?:https?:\/\/)?(?:www\.|m\.)?(?:youtube\.com|youtu\.be)\//i.test(trimmed)) {
    const parsed = parseSafeHttpsUrl(trimmed);
    return parsed ? parsed.toString() : null;
  }

  const handle = trimmed.replace(/^@+/, '').replace(/[^a-zA-Z0-9._-]/g, '');
  if (!handle) return null;
  return `https://youtube.com/@${handle}`;
}

export function buildInstagramUrl(raw: string | undefined | null): string | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;
  if (/^(javascript|data|vbscript|file):/i.test(trimmed)) return null;

  if (/^(?:https?:\/\/)?(?:www\.)?(?:instagram\.com|instagr\.am)\//i.test(trimmed)) {
    const parsed = parseSafeHttpsUrl(trimmed);
    return parsed ? parsed.toString() : null;
  }

  const handle = trimmed.replace(/^@+/, '').replace(/[^a-zA-Z0-9._]/g, '');
  if (!handle) return null;
  return `https://instagram.com/${handle}`;
}

export function buildTelegramChannelUrl(raw: string | undefined | null): string | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;
  if (/^(javascript|data|vbscript|file):/i.test(trimmed)) return null;

  if (/^(?:https?:\/\/)?(?:t\.me|telegram\.me)\//i.test(trimmed)) {
    const parsed = parseSafeHttpsUrl(trimmed);
    return parsed ? parsed.toString() : null;
  }

  return buildTelegramUrl(trimmed);
}

export function buildWhatsappChannelUrl(raw: string | undefined | null): string | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;
  if (/^(javascript|data|vbscript|file):/i.test(trimmed)) return null;

  if (/^(?:https?:\/\/)?(?:www\.)?(?:whatsapp\.com|chat\.whatsapp\.com|wa\.me)\//i.test(trimmed)) {
    const parsed = parseSafeHttpsUrl(trimmed);
    return parsed ? parsed.toString() : null;
  }

  return buildWhatsappUrl(trimmed);
}
