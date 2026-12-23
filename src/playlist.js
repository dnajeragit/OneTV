const CATEGORY_KEYWORDS = {
  news: ['news', 'noticias', 'actualidad', 'informativo'],
  sports: ['sport', 'deporte', 'futbol', 'football'],
  entertainment: ['entertainment', 'entretenimiento', 'movie', 'cine', 'series'],
  music: ['music', 'musica', 'música'],
  kids: ['kids', 'children', 'infantil', 'junior', 'cartoon']
};

function parseAttributes(line) {
  const attributes = {};
  const pattern = /([\w-]+)="([^"]*)"/g;
  let match;

  while ((match = pattern.exec(line)) !== null) {
    attributes[match[1].toLowerCase()] = match[2].trim();
  }

  return attributes;
}

function getExtinfName(line) {
  let insideQuotes = false;
  for (let index = 0; index < line.length; index += 1) {
    if (line[index] === '"') insideQuotes = !insideQuotes;
    if (line[index] === ',' && !insideQuotes) return line.slice(index + 1).trim();
  }
  return '';
}

function getCategory(group = '') {
  const normalized = group.toLocaleLowerCase();
  for (const [category, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
    if (keywords.some(keyword => normalized.includes(keyword))) return category;
  }
  return 'other';
}

export function parseM3U(text) {
  if (typeof text !== 'string' || !text.trim()) {
    throw new Error('La lista está vacía o no es texto válido.');
  }

  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  if (!lines.some(line => /^#EXTM3U(?:\s|$)/i.test(line.trim()))) {
    throw new Error('El archivo recibido no parece ser una lista M3U válida.');
  }

  const channels = [];
  let current = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (line.startsWith('#EXTINF:')) {
      const attributes = parseAttributes(line);
      current = {
        name: getExtinfName(line) || attributes['tvg-name'] || '',
        logo: attributes['tvg-logo'] || '',
        country: attributes['tvg-country'] || '',
        group: attributes['group-title'] || '',
        id: attributes['tvg-id'] || '',
        headers: {
          ...(attributes['http-user-agent'] ? { 'User-Agent': attributes['http-user-agent'] } : {}),
          ...(attributes['http-referrer'] ? { Referer: attributes['http-referrer'] } : {})
        }
      };
      continue;
    }

    const vlcOption = line.match(/^#EXTVLCOPT:http-(referrer|user-agent)=(.*)$/i);
    if (current && vlcOption) {
      current.headers[vlcOption[1].toLowerCase() === 'user-agent' ? 'User-Agent' : 'Referer'] =
        vlcOption[2].trim();
      continue;
    }

    if (line.startsWith('#') || !current) continue;

    let url;
    try {
      const parsedUrl = new URL(line);
      if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
        current = null;
        continue;
      }
      url = parsedUrl.href;
    } catch {
      current = null;
      continue;
    }

    const name = current.name || current.id || url;
    channels.push({
      ...current,
      name,
      url,
      headers: current.headers,
      category: getCategory(current.group),
      key: current.id || `${name.toLocaleLowerCase()}|${url}`
    });
    current = null;
  }

  if (!channels.length) {
    throw new Error('La lista no contiene canales con enlaces HTTP o HTTPS válidos.');
  }

  return channels;
}
