import test from 'node:test';
import assert from 'node:assert/strict';
import { parseM3U } from '../src/playlist.js';

test('parses channel attributes, names, categories and HTTP links', () => {
  const playlist = `#EXTM3U x-tvg-url="https://guide.example/epg.xml"
#EXTINF:-1 tvg-id="news.one" tvg-name="Noticias Uno" tvg-logo="https://img.example/logo.png" tvg-country="Chile" group-title="News, Local" http-user-agent="Base Player" http-referrer="https://guide.example/",Noticias Uno HD
#EXTVLCOPT:http-referrer=https://stream.example/
#EXTVLCOPT:http-user-agent=OneTV Test
https://stream.example/live.m3u8`;

  assert.deepEqual(parseM3U(playlist), [{
    id: 'news.one',
    name: 'Noticias Uno HD',
    logo: 'https://img.example/logo.png',
    country: 'Chile',
    group: 'News, Local',
    headers: {
      'User-Agent': 'OneTV Test',
      Referer: 'https://stream.example/'
    },
    url: 'https://stream.example/live.m3u8',
    category: 'news',
    key: 'news.one'
  }]);
});

test('ignores malformed and non-HTTP stream URLs without losing later channels', () => {
  const playlist = `#EXTM3U
#EXTINF:-1,Invalid
javascript:alert(1)
#EXTINF:-1,Valid
https://stream.example/good.m3u8`;

  assert.deepEqual(parseM3U(playlist).map(channel => channel.name), ['Valid']);
});

test('reports invalid and empty playlists clearly', () => {
  assert.throws(() => parseM3U(''), /vacía/);
  assert.throws(() => parseM3U('#EXTM3U\n#EXTINF:-1,No URL'), /no contiene canales/);
  assert.throws(() => parseM3U('#EXTINF:-1,No header\nhttps://stream.example/a'), /M3U válida/);
});
