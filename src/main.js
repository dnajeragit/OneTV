import { parseM3U } from './playlist.js';

const PLAYLIST_URL = 'https://iptv-org.github.io/iptv/index.m3u';
const PAGE_SIZE = 72;
const FAVORITES_KEY = 'onetv-favorites-v1';
const INITIAL_BUFFER_SECONDS = 3;
const INITIAL_BUFFER_TIMEOUT_MS = 7000;

const elements = {
  grid: document.getElementById('channelGrid'),
  search: document.getElementById('searchInput'),
  country: document.getElementById('countrySelect'),
  count: document.getElementById('resultCount'),
  status: document.getElementById('statusMessage'),
  loadMore: document.getElementById('loadMoreButton'),
  reload: document.getElementById('reloadButton'),
  title: document.getElementById('pageTitle'),
  dialog: document.getElementById('playerDialog'),
  video: document.getElementById('videoPlayer'),
  videoPlaceholder: document.getElementById('videoPlaceholder'),
  videoStatus: document.getElementById('videoStatus'),
  playerTitle: document.getElementById('playerTitle'),
  playerCountry: document.getElementById('playerCountry')
};

const isNativePlatform = window.Capacitor?.isNativePlatform?.() ?? false;
document.body.classList.toggle('native-app', isNativePlatform);
const nativeVideoPlayer = isNativePlatform
  ? window.capacitorVideoPlayer?.VideoPlayer
  : null;

const state = {
  channels: [],
  visibleCount: PAGE_SIZE,
  category: 'all',
  view: 'all',
  query: '',
  country: '',
  favorites: new Set(),
  hls: null,
  bufferTimer: null,
  hlsRecoveries: { network: false, media: false }
};

function setStatus(message = '', kind = '') {
  elements.status.textContent = message;
  elements.status.className = `status-message${kind ? ` ${kind}` : ''}`;
}

function getFavorites() {
  try {
    const stored = JSON.parse(localStorage.getItem(FAVORITES_KEY) || '[]');
    if (!Array.isArray(stored) || stored.some(value => typeof value !== 'string')) {
      throw new Error('El formato guardado no es válido.');
    }
    return new Set(stored);
  } catch (error) {
    console.error('No se pudieron cargar los favoritos guardados.', error);
    setStatus('No se pudieron leer los favoritos guardados en este dispositivo.', 'error');
    return new Set();
  }
}

function saveFavorites() {
  try {
    localStorage.setItem(FAVORITES_KEY, JSON.stringify([...state.favorites]));
  } catch (error) {
    console.error('No se pudieron guardar los favoritos.', error);
    setStatus('No se pudieron guardar los favoritos en este dispositivo.', 'error');
  }
}

function makeElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function channelMatches(channel) {
  const query = state.query.toLocaleLowerCase();
  const matchesQuery = !query || [channel.name, channel.country, channel.group]
    .some(value => value.toLocaleLowerCase().includes(query));
  const matchesCountry = !state.country || channel.country === state.country;
  const matchesCategory = state.category === 'all' || channel.category === state.category;
  const matchesView = state.view !== 'favorites' || state.favorites.has(channel.key);
  return matchesQuery && matchesCountry && matchesCategory && matchesView;
}

function channelCard(channel) {
  const card = makeElement('article', 'channel-card');
  const watch = makeElement('button', 'channel-watch');
  watch.type = 'button';
  watch.setAttribute('aria-label', `Ver ${channel.name}`);

  const logoBox = makeElement('span', 'channel-logo');
  if (channel.logo) {
    const image = makeElement('img');
    image.src = channel.logo;
    image.alt = '';
    image.loading = 'lazy';
    image.referrerPolicy = 'no-referrer';
    image.addEventListener('error', () => {
      image.remove();
      logoBox.append(makeElement('span', 'logo-fallback', 'TV'));
    }, { once: true });
    logoBox.append(image);
  } else {
    logoBox.append(makeElement('span', 'logo-fallback', 'TV'));
  }

  const play = makeElement('span', 'card-play', '▶');
  logoBox.append(play);
  watch.append(logoBox);

  const copy = makeElement('span', 'channel-copy');
  copy.append(makeElement('strong', 'channel-name', channel.name));
  copy.append(makeElement('span', 'channel-country', channel.country || channel.group || 'Canal en directo'));
  watch.append(copy);
  watch.addEventListener('click', () => openPlayer(channel));

  const favorite = makeElement('button', 'favorite-button', state.favorites.has(channel.key) ? '♥' : '♡');
  favorite.type = 'button';
  favorite.setAttribute('aria-label', state.favorites.has(channel.key)
    ? `Quitar ${channel.name} de favoritos`
    : `Agregar ${channel.name} a favoritos`);
  favorite.setAttribute('aria-pressed', String(state.favorites.has(channel.key)));
  favorite.addEventListener('click', () => toggleFavorite(channel));

  card.append(watch, favorite);
  return card;
}

function render() {
  const filtered = state.channels.filter(channelMatches);
  const visible = filtered.slice(0, state.visibleCount);
  const fragment = document.createDocumentFragment();
  visible.forEach(channel => fragment.append(channelCard(channel)));
  elements.grid.replaceChildren(fragment);

  const count = filtered.length.toLocaleString('es');
  elements.count.textContent = state.channels.length
    ? state.view === 'favorites'
      ? `${count} ${filtered.length === 1 ? 'canal favorito' : 'canales favoritos'}`
      : `${count} ${filtered.length === 1 ? 'canal' : 'canales'}`
    : 'Cargando canales...';
  elements.loadMore.hidden = visible.length >= filtered.length;
  if (!filtered.length && state.channels.length) {
    setStatus(state.view === 'favorites' && state.favorites.size === 0
      ? 'Aún no tienes canales favoritos.'
      : 'No encontramos canales con esos filtros.');
  } else if (elements.status.classList.contains('error') && elements.status.textContent) {
    // Keep storage and network errors visible until the user retries.
  } else {
    setStatus('');
  }
}

function fillCountries() {
  const countries = [...new Set(state.channels.map(channel => channel.country).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'es'));
  elements.country.closest('.country-select-label').hidden = countries.length === 0;
  const options = [new Option('Todos los países', ''), ...countries.map(country => new Option(country, country))];
  elements.country.replaceChildren(...options);
}

async function loadPlaylist() {
  elements.reload.disabled = true;
  setStatus('Cargando la guía de canales...');
  try {
    const response = await fetch(PLAYLIST_URL, { cache: 'no-cache' });
    if (!response.ok) throw new Error(`La guía respondió con el estado HTTP ${response.status}.`);
    const channels = parseM3U(await response.text());
    state.channels = channels;
    state.visibleCount = PAGE_SIZE;
    fillCountries();
    setStatus('');
    render();
  } catch (error) {
    console.error('No se pudo cargar la lista M3U.', error);
    setStatus('No se pudo cargar la guía. Comprueba tu conexión e inténtalo de nuevo.', 'error');
    elements.count.textContent = 'Guía no disponible';
  } finally {
    elements.reload.disabled = false;
  }
}

function toggleFavorite(channel) {
  if (state.favorites.has(channel.key)) state.favorites.delete(channel.key);
  else state.favorites.add(channel.key);
  saveFavorites();
  render();
}

function setVideoMessage(message, isError = false) {
  elements.videoStatus.textContent = message;
  elements.videoPlaceholder.classList.toggle('error', isError);
  elements.videoPlaceholder.hidden = false;
}

function showPlayerError(channel, message) {
  elements.playerTitle.textContent = channel.name;
  elements.playerCountry.textContent = [channel.country, channel.group].filter(Boolean).join(' · ');
  setVideoMessage(message, true);
  elements.dialog.showModal();
  elements.video.hidden = true;
}

function stopBufferWait() {
  if (state.bufferTimer === null) return;
  window.clearInterval(state.bufferTimer);
  state.bufferTimer = null;
}

function stopStream() {
  stopBufferWait();
  if (state.hls) {
    state.hls.destroy();
    state.hls = null;
  }
  elements.video.pause();
  elements.video.removeAttribute('src');
  elements.video.load();
  elements.video.hidden = true;
}

async function openNativePlayer(channel) {
  stopStream();

  if (!nativeVideoPlayer) {
    showPlayerError(channel, 'El reproductor nativo no está disponible. Sincroniza Android y vuelve a compilar la app.');
    return;
  }

  try {
    const result = await nativeVideoPlayer.initPlayer({
      mode: 'fullscreen',
      playerId: 'onetv-live-player',
      url: channel.url,
      title: channel.name,
      smallTitle: channel.country || channel.group || 'En directo',
      headers: channel.headers,
      showControls: true,
      chromecast: false,
      accentColor: '#A78BFA'
    });

    if (result?.result === false) {
      throw new Error(result.message || 'El reproductor nativo rechazó el stream.');
    }
  } catch (error) {
    console.error('No se pudo abrir el reproductor nativo.', error);
    showPlayerError(channel, 'No se pudo iniciar este canal en el reproductor nativo. Puede que la señal haya cambiado o no sea compatible.');
  }
}

function openPlayer(channel) {
  if (window.Capacitor?.isNativePlatform?.()) {
    void openNativePlayer(channel);
    return;
  }

  stopStream();
  elements.playerTitle.textContent = channel.name;
  elements.playerCountry.textContent = [channel.country, channel.group].filter(Boolean).join(' · ');
  setVideoMessage('Conectando con la señal...');
  elements.dialog.showModal();
  elements.video.hidden = false;

  if (window.location.protocol === 'https:' && new URL(channel.url).protocol === 'http:') {
    setVideoMessage(
      'Este canal usa HTTP sin cifrar y el navegador bloquea su reproducción desde una página HTTPS.',
      true
    );
    return;
  }

  const nativeHls = elements.video.canPlayType('application/vnd.apple.mpegurl')
    || elements.video.canPlayType('application/x-mpegURL');
  const isHlsUrl = /\.m3u8?(?:$|[?#])/i.test(channel.url);

  if (nativeHls) {
    elements.video.src = channel.url;
    elements.video.play().catch(error => {
      console.warn('La reproducción requiere iniciar manualmente o no está disponible.', error);
      setVideoMessage('Pulsa reproducir o prueba otro canal.', true);
    });
  } else if (window.Hls && window.Hls.isSupported()) {
    state.hlsRecoveries = { network: false, media: false };
    state.hls = new window.Hls({ enableWorker: true });
    state.hls.loadSource(channel.url);
    state.hls.attachMedia(elements.video);
    state.hls.on(window.Hls.Events.MANIFEST_PARSED, () => {
      setVideoMessage('Preparando la señal...');
      const bufferStartedAt = Date.now();
      state.bufferTimer = window.setInterval(() => {
        const buffered = elements.video.buffered;
        const currentTime = elements.video.currentTime;
        let bufferedSeconds = 0;

        for (let index = 0; index < buffered.length; index += 1) {
          if (buffered.start(index) <= currentTime && buffered.end(index) >= currentTime) {
            bufferedSeconds = buffered.end(index) - currentTime;
            break;
          }
        }

        if (bufferedSeconds < INITIAL_BUFFER_SECONDS
          && Date.now() - bufferStartedAt < INITIAL_BUFFER_TIMEOUT_MS) return;

        window.clearInterval(state.bufferTimer);
        state.bufferTimer = null;
        if (bufferedSeconds < INITIAL_BUFFER_SECONDS) {
          setVideoMessage('La señal tarda en estabilizarse; iniciando con el buffer disponible...');
        }
        elements.video.play().catch(error => {
          console.warn('El navegador no pudo iniciar la reproducción automáticamente.', error);
          setVideoMessage('Pulsa reproducir para iniciar el canal.');
        });
      }, 250);
    });
    state.hls.on(window.Hls.Events.ERROR, (_event, data) => {
      if (!data.fatal) return;
      console.error('Error fatal del stream HLS.', data);

      try {
        if (data.type === window.Hls.ErrorTypes.NETWORK_ERROR && !state.hlsRecoveries.network) {
          state.hlsRecoveries.network = true;
          setVideoMessage('Se interrumpió la señal; intentando reconectar...');
          state.hls.startLoad(-1);
          return;
        }

        if (data.type === window.Hls.ErrorTypes.MEDIA_ERROR && !state.hlsRecoveries.media) {
          state.hlsRecoveries.media = true;
          setVideoMessage('Recuperando la reproducción...');
          state.hls.recoverMediaError();
          return;
        }
      } catch (error) {
        console.error('No se pudo recuperar el stream HLS.', error);
      }

      stopBufferWait();
      const message = data.type === window.Hls.ErrorTypes.NETWORK_ERROR
        ? 'El servidor no está entregando la señal de forma estable. Intenta de nuevo más tarde.'
        : 'El navegador no pudo decodificar esta señal. Prueba otro canal o abre OneTV en Android.';
      setVideoMessage(message, true);
    });
  } else if (isHlsUrl) {
    setVideoMessage(
      'Este navegador necesita el reproductor HLS de OneTV, pero no se pudo cargar. Prepara la versión web e inténtalo otra vez.',
      true
    );
  } else {
    elements.video.src = channel.url;
    elements.video.play().catch(error => {
      console.warn('El formato de este stream no es compatible con el navegador.', error);
      setVideoMessage('Este dispositivo no puede reproducir el formato de este canal.', true);
    });
  }
}

function closePlayer() {
  if (elements.dialog.open) elements.dialog.close();
  stopStream();
}

elements.search.addEventListener('input', () => {
  state.query = elements.search.value.trim();
  state.visibleCount = PAGE_SIZE;
  render();
});

elements.country.addEventListener('change', () => {
  state.country = elements.country.value;
  state.visibleCount = PAGE_SIZE;
  render();
});

document.getElementById('categoryFilters').addEventListener('click', event => {
  const button = event.target.closest('[data-category]');
  if (!button) return;
  state.category = button.dataset.category;
  state.visibleCount = PAGE_SIZE;
  document.querySelectorAll('.filter-chip').forEach(chip => {
    chip.classList.toggle('selected', chip === button);
  });
  render();
});

document.querySelector('.navigation').addEventListener('click', event => {
  const button = event.target.closest('[data-view]');
  if (!button) return;
  state.view = button.dataset.view;
  document.querySelectorAll('.nav-button').forEach(item => {
    item.classList.toggle('active', item === button);
  });
  elements.title.textContent = state.view === 'favorites' ? 'Mis favoritos' : 'Explora canales';
  state.visibleCount = PAGE_SIZE;
  render();
});

elements.loadMore.addEventListener('click', () => {
  state.visibleCount += PAGE_SIZE;
  render();
});
elements.reload.addEventListener('click', loadPlaylist);
document.getElementById('closePlayerButton').addEventListener('click', closePlayer);
elements.dialog.addEventListener('click', event => {
  if (event.target === elements.dialog) closePlayer();
});
elements.dialog.addEventListener('close', stopStream);
elements.video.addEventListener('playing', () => {
  elements.videoPlaceholder.hidden = true;
});
elements.video.addEventListener('waiting', () => setVideoMessage('Cargando la señal...'));
elements.video.addEventListener('error', () => {
  setVideoMessage('No se pudo reproducir este canal. Puede estar fuera de línea o no ser compatible.', true);
});
document.addEventListener('keydown', event => {
  if (event.key === '/' && !['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) {
    event.preventDefault();
    elements.search.focus();
  }
});

state.favorites = getFavorites();
loadPlaylist();
