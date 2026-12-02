const $ = (selector, root = document) => root.querySelector(selector);

const LANGUAGES = [
  { code: 'tr', name: 'Türkçe', tr: 'Türkçe', en: 'Turkish', bcp47: 'tr-TR' },
  { code: 'en', name: 'English', tr: 'İngilizce', en: 'English', bcp47: 'en-US' },
  { code: 'de', name: 'Deutsch', tr: 'Almanca', en: 'German', bcp47: 'de-DE' },
  { code: 'fr', name: 'Français', tr: 'Fransızca', en: 'French', bcp47: 'fr-FR' },
  { code: 'es', name: 'Español', tr: 'İspanyolca', en: 'Spanish', bcp47: 'es-ES' },
  { code: 'it', name: 'Italiano', tr: 'İtalyanca', en: 'Italian', bcp47: 'it-IT' },
  { code: 'pt', name: 'Português', tr: 'Portekizce', en: 'Portuguese', bcp47: 'pt-PT' },
  { code: 'nl', name: 'Nederlands', tr: 'Hollandaca', en: 'Dutch', bcp47: 'nl-NL' },
  { code: 'ru', name: 'Русский', tr: 'Rusça', en: 'Russian', bcp47: 'ru-RU' },
  { code: 'uk', name: 'Українська', tr: 'Ukraynaca', en: 'Ukrainian', bcp47: 'uk-UA' },
  { code: 'pl', name: 'Polski', tr: 'Lehçe', en: 'Polish', bcp47: 'pl-PL' },
  { code: 'ro', name: 'Română', tr: 'Rumence', en: 'Romanian', bcp47: 'ro-RO' },
  { code: 'bg', name: 'Български', tr: 'Bulgarca', en: 'Bulgarian', bcp47: 'bg-BG' },
  { code: 'el', name: 'Ελληνικά', tr: 'Yunanca', en: 'Greek', bcp47: 'el-GR' },
  { code: 'cs', name: 'Čeština', tr: 'Çekçe', en: 'Czech', bcp47: 'cs-CZ' },
  { code: 'hu', name: 'Magyar', tr: 'Macarca', en: 'Hungarian', bcp47: 'hu-HU' },
  { code: 'sv', name: 'Svenska', tr: 'İsveççe', en: 'Swedish', bcp47: 'sv-SE' },
  { code: 'da', name: 'Dansk', tr: 'Danca', en: 'Danish', bcp47: 'da-DK' },
  { code: 'fi', name: 'Suomi', tr: 'Fince', en: 'Finnish', bcp47: 'fi-FI' },
  { code: 'no', name: 'Norsk', tr: 'Norveççe', en: 'Norwegian', bcp47: 'nb-NO' },
  { code: 'ar', name: 'العربية', tr: 'Arapça', en: 'Arabic', bcp47: 'ar-SA' },
  { code: 'fa', name: 'فارسی', tr: 'Farsça', en: 'Persian', bcp47: 'fa-IR' },
  { code: 'he', name: 'עברית', tr: 'İbranice', en: 'Hebrew', bcp47: 'he-IL' },
  { code: 'ur', name: 'اردو', tr: 'Urduca', en: 'Urdu', bcp47: 'ur-PK' },
  { code: 'hi', name: 'हिन्दी', tr: 'Hintçe', en: 'Hindi', bcp47: 'hi-IN' },
  { code: 'az', name: 'Azərbaycanca', tr: 'Azerice', en: 'Azerbaijani', bcp47: 'az-AZ' },
  { code: 'kk', name: 'Қазақша', tr: 'Kazakça', en: 'Kazakh', bcp47: 'kk-KZ' },
  { code: 'zh', name: '中文', tr: 'Çince', en: 'Chinese', bcp47: 'zh-CN' },
  { code: 'ja', name: '日本語', tr: 'Japonca', en: 'Japanese', bcp47: 'ja-JP' },
  { code: 'ko', name: '한국어', tr: 'Korece', en: 'Korean', bcp47: 'ko-KR' },
  { code: 'id', name: 'Bahasa Indonesia', tr: 'Endonezce', en: 'Indonesian', bcp47: 'id-ID' },
  { code: 'vi', name: 'Tiếng Việt', tr: 'Vietnamca', en: 'Vietnamese', bcp47: 'vi-VN' },
  { code: 'th', name: 'ไทย', tr: 'Tayca', en: 'Thai', bcp47: 'th-TH' },
];

const SESSION_KEY = 'translater-go.session.v1';
const HISTORY_KEY = 'translater-go.saveHistory';
const SENSITIVITY_KEY = 'translater-go.sensitivity';

const state = {
  settings: null,
  turns: [],
  summary: '',
  startedAt: null,
  busy: 0,
  lastError: '',
  ttsActive: false,
  ignoreUntil: 0,
  railOpen: false,
  langSide: 'a',
  devices: [],
  sources: {},
  saveHistory: localStorage.getItem(HISTORY_KEY) !== '0',
  sensitivity: Number(localStorage.getItem(SENSITIVITY_KEY) || 1),
  renderFrame: 0,
  forceBottom: false,
  summaryBusy: false,
};

function uid() {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    /* yoksay */
  }
  return `t-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function getLanguage(code) {
  return LANGUAGES.find((language) => language.code === code) ?? LANGUAGES[0];
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function errorText(error) {
  const message = error?.message || 'Bilinmeyen hata';
  return error?.hint ? `${message} — ${error.hint}` : message;
}

function isLocalEndpoint(baseUrl) {
  try {
    const host = new URL(baseUrl).hostname.toLowerCase();
    return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '0.0.0.0' || host.endsWith('.local');
  } catch {
    return false;
  }
}

function formatDuration(ms) {
  const total = Math.max(0, Math.floor(Number(ms || 0) / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function formatClock(timestamp) {
  return new Intl.DateTimeFormat('tr-TR', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(Number(timestamp) || Date.now()));
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function inlineMarkdown(value) {
  return value
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/`(.+?)`/g, '<code>$1</code>');
}

function renderMarkdownLite(text) {
  const lines = escapeHtml(text).split('\n');
  const out = [];
  let inList = false;
  const closeList = () => {
    if (inList) {
      out.push('</ul>');
      inList = false;
    }
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      closeList();
      continue;
    }
    if (/^[-*•]\s+/.test(trimmed)) {
      if (!inList) {
        out.push('<ul>');
        inList = true;
      }
      out.push(`<li>${inlineMarkdown(trimmed.replace(/^[-*•]\s+/, ''))}</li>`);
      continue;
    }
    closeList();
    const heading = trimmed.match(/^(#{1,4})\s+(.*)$/);
    if (heading) {
      const level = Math.min(4, heading[1].length + 1);
      out.push(`<h${level}>${inlineMarkdown(heading[2])}</h${level}>`);
      continue;
    }
    out.push(`<p>${inlineMarkdown(trimmed)}</p>`);
  }
  closeList();
  return out.join('');
}

async function api(path, { method = 'GET', body, headers = {} } = {}) {
  const options = { method, headers: { ...headers } };
  if (body !== undefined && body !== null) {
    if (body instanceof ArrayBuffer || ArrayBuffer.isView(body) || body instanceof Blob) {
      options.body = body;
    } else {
      options.headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(body);
    }
  }

  let response;
  try {
    response = await fetch(path, options);
  } catch {
    throw new Error('Go sunucusuna ulaşılamadı');
  }

  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = null;
  }

  if (!response.ok) {
    const error = new Error(data?.error || text || `HTTP ${response.status}`);
    error.hint = data?.hint || '';
    throw error;
  }
  return data ?? {};
}

/* ---------- session ---------- */

function newSession() {
  return { turns: [], summary: '', startedAt: null };
}

function loadSession() {
  if (!state.saveHistory) return null;
  try {
    const parsed = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
    if (!parsed || !Array.isArray(parsed.turns)) return null;
    return {
      startedAt: Number(parsed.startedAt) || null,
      summary: typeof parsed.summary === 'string' ? parsed.summary : '',
      turns: parsed.turns
        .filter((turn) => turn && typeof turn.text === 'string' && (turn.side === 'a' || turn.side === 'b'))
        .map((turn) => ({
          ...turn,
          pending: false,
          translation: typeof turn.translation === 'string' ? turn.translation : '',
          error: turn.error || (turn.pending ? 'Çeviri tamamlanmadı' : ''),
        })),
    };
  } catch {
    return null;
  }
}

function persistSession() {
  if (!state.saveHistory) {
    localStorage.removeItem(SESSION_KEY);
    return;
  }
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify({
      startedAt: state.startedAt,
      summary: state.summary,
      turns: state.turns.map((turn) => ({
        id: turn.id,
        side: turn.side,
        from: turn.from,
        to: turn.to,
        text: turn.text,
        translation: turn.translation || '',
        ts: turn.ts,
        sttMs: turn.sttMs || 0,
        trMs: turn.trMs || 0,
        error: turn.error || '',
        pending: Boolean(turn.pending),
      })),
    }));
  } catch {
    /* depolama kapalı olabilir */
  }
}

function addTurn(side, text, from, to, sttMs = 0) {
  const turn = {
    id: uid(),
    side,
    from,
    to,
    text,
    translation: '',
    ts: Date.now(),
    sttMs,
    trMs: 0,
    pending: true,
    error: '',
  };
  state.turns.push(turn);
  if (!state.startedAt) state.startedAt = turn.ts;
  persistSession();
  scheduleRender('bottom');
  return turn;
}

async function translateTurn(turn) {
  state.busy += 1;
  state.lastError = '';
  renderStatus();
  renderRail();

  let speakAfter = false;
  try {
    const data = await api('/api/translate', {
      method: 'POST',
      body: { text: turn.text, from: turn.from, to: turn.to },
    });
    turn.translation = data.translation || '';
    turn.trMs = data.ms || 0;
    turn.pending = false;
    turn.error = '';
    speakAfter = Boolean(state.settings.tts && turn.translation);
  } catch (error) {
    turn.pending = false;
    turn.error = errorText(error);
    state.lastError = turn.error;
  } finally {
    state.busy = Math.max(0, state.busy - 1);
    persistSession();
    scheduleRender();
  }
  if (speakAfter) queueSpeech(turn);
}

let speechQueue = Promise.resolve();

function queueSpeech(turn) {
  speechQueue = speechQueue
    .then(() => maybeSpeak(turn))
    .catch(() => {});
  return speechQueue;
}

async function maybeSpeak(turn) {
  if (!state.settings?.tts || !turn.translation) return;
  state.ttsActive = true;
  state.ignoreUntil = Date.now() + 500;
  for (const source of Object.values(state.sources)) source.resetSegment();
  renderStatus();
  renderRail();
  try {
    await speak(turn.translation, getLanguage(turn.to).bcp47, state.settings.ttsRate);
  } finally {
    await delay(400);
    state.ttsActive = false;
    for (const source of Object.values(state.sources)) source.resetSegment();
    renderStatus();
    renderRail();
  }
}

function speak(text, lang, rate = 1) {
  if (!('speechSynthesis' in window) || !text) return Promise.resolve();
  const synth = window.speechSynthesis;
  synth.cancel();

  return new Promise((resolve) => {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang;
    utterance.rate = Math.min(1.6, Math.max(0.5, Number(rate) || 1));

    const voices = synth.getVoices() || [];
    const base = lang.split('-')[0].toLowerCase();
    const voice = voices.find((item) => item.lang?.toLowerCase() === lang.toLowerCase())
      || voices.find((item) => item.lang?.toLowerCase().startsWith(base));
    if (voice) utterance.voice = voice;

    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      clearTimeout(fallback);
      resolve();
    };
    const fallback = setTimeout(done, Math.min(30000, Math.max(5000, text.length * 90)));
    utterance.onend = done;
    utterance.onerror = done;
    synth.speak(utterance);
  });
}

function stopSpeaking() {
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
}

/* ---------- rendering ---------- */

function scheduleRender(scroll = 'preserve') {
  if (scroll === 'bottom') state.forceBottom = true;
  if (state.renderFrame) return;
  state.renderFrame = requestAnimationFrame(() => {
    state.renderFrame = 0;
    render();
  });
}

function render({ scroll = 'preserve' } = {}) {
  applyRail();
  renderTranscript();
  renderLanguages();
  renderSources();
  renderStatus();
  renderRail();
  renderSummary();
  updateClock();

  const wrap = $('#transcriptWrap');
  const nearBottom = wrap.scrollHeight - wrap.scrollTop - wrap.clientHeight < 180;
  const shouldScroll = scroll === 'bottom' || state.forceBottom || nearBottom;
  state.forceBottom = false;
  if (shouldScroll) {
    requestAnimationFrame(() => {
      wrap.scrollTop = wrap.scrollHeight;
    });
  }
}

function renderTranscript() {
  $('#emptyState').hidden = state.turns.length > 0;
  $('#sessionChip').hidden = !state.startedAt;
  $('#turnCount').textContent = `${state.turns.length} cümle`;
  $('#turnList').replaceChildren(...state.turns.map(createTurnEl));
}

function createTurnEl(turn) {
  const article = document.createElement('article');
  article.className = `turn turn-${turn.side}${turn.pending ? ' is-pending' : ''}`;
  article.dataset.id = turn.id;

  const meta = document.createElement('div');
  meta.className = 'turn-meta';
  meta.append(
    span('turn-who', turn.side === 'a' ? 'Mikrofon' : 'Bilgisayar sesi'),
    span('turn-code', String(turn.from || '').toUpperCase()),
    span('turn-time', formatClock(turn.ts)),
  );
  const latency = (turn.sttMs || 0) + (turn.trMs || 0);
  if (latency > 0) meta.append(span('turn-latency', `${(latency / 1000).toFixed(1)} sn`));

  const original = document.createElement('p');
  original.className = 'turn-original';
  original.dir = 'auto';
  original.textContent = turn.text;

  const translation = document.createElement('p');
  translation.className = 'turn-translation';
  translation.dir = 'auto';
  const incomplete = !turn.pending && !turn.error && !turn.translation;

  if (turn.error || incomplete) {
    translation.textContent = turn.translation || '—';
    if (!turn.translation) translation.classList.add('is-muted');
  } else if (turn.pending && !turn.translation) {
    translation.classList.add('is-muted');
    translation.append(createSpinner(), document.createTextNode(' çevriliyor'));
  } else {
    translation.textContent = turn.translation || '';
    if (turn.pending) translation.append(createCaret());
  }

  article.append(meta, original, translation);

  if (turn.error || incomplete) {
    const errorRow = document.createElement('div');
    errorRow.className = 'turn-error';
    const message = document.createElement('span');
    message.textContent = turn.error || 'Bu cümle çevrilmedi.';
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'text-btn';
    retry.dataset.action = 'retry';
    retry.dataset.id = turn.id;
    retry.textContent = 'Yeniden dene';
    errorRow.append(message, retry);
    article.append(errorRow);
  }

  if (turn.translation) {
    const actions = document.createElement('div');
    actions.className = 'turn-actions';
    actions.append(
      actionButton('replay', turn.id, 'Sesli oku', 'play'),
      actionButton('copy', turn.id, 'Kopyala', 'copy'),
    );
    article.append(actions);
  }

  return article;
}

function actionButton(action, id, label, iconName) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'icon-btn';
  button.dataset.action = action;
  button.dataset.id = id;
  button.setAttribute('aria-label', label);
  button.title = label;
  button.append(icon(iconName));
  return button;
}

function span(className, text) {
  const element = document.createElement('span');
  element.className = className;
  element.textContent = text;
  return element;
}

function createSpinner() {
  const element = document.createElement('span');
  element.className = 'spinner';
  element.setAttribute('aria-hidden', 'true');
  return element;
}

function createCaret() {
  const element = document.createElement('span');
  element.className = 'caret';
  element.setAttribute('aria-hidden', 'true');
  return element;
}

function renderLanguages() {
  const a = getLanguage(state.settings.langA);
  const b = getLanguage(state.settings.langB);
  $('#langA .lang-name').textContent = a.name;
  $('#langA .lang-code').textContent = a.code.toUpperCase();
  $('#langB .lang-name').textContent = b.name;
  $('#langB .lang-code').textContent = b.code.toUpperCase();
  $('#langNote').textContent = `${a.name} → ${b.name} · iki yönlü`;
  $('#railPair').textContent = `${a.code.toUpperCase()} → ${b.code.toUpperCase()}`;

  const micRoute = $('#micCard .source-route');
  const sysRoute = $('#sysCard .source-route');
  if (micRoute) micRoute.textContent = `${a.name} → ${b.name}`;
  if (sysRoute) sysRoute.textContent = `${b.name} → ${a.name}`;

  const ttsButton = $('#btnTts');
  const enabled = Boolean(state.settings.tts);
  ttsButton.setAttribute('aria-pressed', String(enabled));
  ttsButton.title = enabled ? 'Çeviriyi sesli oku' : 'Sesli okuma kapalı';
  ttsButton.querySelector('use')?.setAttribute('href', enabled ? '#i-volume' : '#i-volume-off');
}

function renderSources() {
  renderSource(state.sources.mic);
  renderSource(state.sources.system);
}

function renderSource(source) {
  if (!source) return;
  const card = $(source.kind === 'mic' ? '#micCard' : '#sysCard');
  const toggle = $(source.kind === 'mic' ? '#micToggle' : '#sysToggle');
  const stateEl = $(source.kind === 'mic' ? '#micState' : '#sysState');
  const meter = $(source.kind === 'mic' ? '#micMeter' : '#sysMeter');

  card.classList.toggle('is-active', source.active || source.starting);
  toggle.disabled = source.starting;
  toggle.setAttribute('aria-pressed', String(source.active));
  toggle.textContent = source.active ? 'Durdur' : source.starting ? 'Bekle…' : 'Başlat';

  if (source.starting) stateEl.textContent = 'İzin bekleniyor…';
  else if (source.active) stateEl.textContent = source.pending > 0 ? `İşleniyor (${source.pending})` : 'Dinliyor';
  else if (source.error) stateEl.textContent = 'Hata';
  else stateEl.textContent = 'Hazır';

  if (!source.active) meter.style.setProperty('--level', '0');
}

function renderStatus() {
  const pill = $('#btnStatus');
  const text = $('#statusText');
  pill.classList.remove('is-ready', 'is-busy', 'is-error');
  const active = Object.values(state.sources).filter((source) => source.active);
  const starting = Object.values(state.sources).some((source) => source.starting);

  if (state.busy > 0) {
    pill.classList.add('is-busy');
    text.textContent = 'Çeviriyor';
    pill.title = 'Çeviri sürüyor';
  } else if (starting) {
    pill.classList.add('is-busy');
    text.textContent = 'İzin bekleniyor';
    pill.title = 'Tarayıcı izni bekleniyor';
  } else if (state.lastError) {
    pill.classList.add('is-error');
    text.textContent = 'Hata';
    pill.title = state.lastError;
  } else if (!state.settings.hasKey && !isLocalEndpoint(state.settings.baseUrl)) {
    text.textContent = 'Anahtar yok';
    pill.title = 'API anahtarı gir';
  } else if (state.ttsActive) {
    pill.classList.add('is-ready');
    text.textContent = 'Seslendiriyor';
    pill.title = 'Çeviri sesli okunuyor';
  } else if (active.length > 0) {
    pill.classList.add('is-ready');
    text.textContent = active.length > 1 ? '2 kaynak dinliyor' : 'Dinliyor';
    pill.title = 'Ses kaynakları açık';
  } else {
    pill.classList.add('is-ready');
    text.textContent = 'Hazır';
    pill.title = 'API bağlantısı hazır';
  }
}

function renderRail() {
  $('#railTurns').textContent = String(state.turns.length);
  const active = Object.values(state.sources).filter((source) => source.active).length;
  $('#railSources').textContent = `${active} etkin`;
  $('#railState').textContent = state.ttsActive
    ? 'Seslendiriyor'
    : active > 0
      ? 'Dinliyor'
      : state.busy > 0
        ? 'Çeviriyor'
        : state.summaryBusy
          ? 'Özetliyor'
          : 'Hazır';

  const button = $('#btnSummary');
  button.disabled = state.turns.length === 0 || state.summaryBusy;
  button.textContent = state.summaryBusy ? 'Özetleniyor…' : state.summary ? 'Yenile' : 'Özet çıkar';
}

function renderSummary() {
  const body = $('#summaryBody');
  body.replaceChildren();
  const summary = state.summary || '';

  if (summary) {
    const wrapper = document.createElement('div');
    wrapper.innerHTML = renderMarkdownLite(summary);
    body.append(...wrapper.childNodes);
  } else if (state.summaryBusy) {
    const paragraph = document.createElement('p');
    paragraph.className = 'rail-empty';
    paragraph.append(createSpinner(), document.createTextNode(' Özetleniyor…'));
    body.append(paragraph);
  } else {
    const paragraph = document.createElement('p');
    paragraph.className = 'rail-empty';
    paragraph.textContent = 'Konuşma ilerledikçe buradan tek tuşla Türkçe bir özet çıkarabilirsin.';
    body.append(paragraph);
  }

  if (summary) {
    const actions = document.createElement('div');
    actions.className = 'summary-actions';
    const copy = document.createElement('button');
    copy.type = 'button';
    copy.className = 'text-btn';
    copy.dataset.copySummary = 'true';
    copy.append(icon('copy'), document.createTextNode('Kopyala'));
    actions.append(copy);
    body.append(actions);
  }
}

function updateClock() {
  const label = state.startedAt ? formatDuration(Date.now() - state.startedAt) : '00:00';
  $('#sessionTimer').textContent = label;
  $('#railTimer').textContent = label;
}

function applyRail() {
  const rail = $('#rail');
  rail.classList.toggle('is-open', state.railOpen);
  rail.classList.toggle('is-closed', !state.railOpen);
  $('#btnRail').setAttribute('aria-pressed', String(state.railOpen));
  const mobile = window.matchMedia('(max-width: 1099px)').matches;
  $('#railBackdrop').classList.toggle('is-visible', state.railOpen && mobile);
}

function setRail(open) {
  state.railOpen = open;
  applyRail();
}

/* ---------- audio ---------- */

class AudioSource {
  constructor(kind) {
    this.kind = kind;
    this.side = kind === 'mic' ? 'a' : 'b';
    this.label = kind === 'mic' ? 'Mikrofon' : 'Bilgisayar sesi';
    this.mode = kind === 'system' ? 'display' : 'device';
    this.deviceId = '';
    this.active = false;
    this.starting = false;
    this.stopping = false;
    this.generation = 0;
    this.level = 0;
    this.noise = 0.004;
    this.sampleRate = 48000;
    this.queue = Promise.resolve();
    this.pending = 0;
    this.error = '';
    this.segment = [];
    this.preRoll = [];
    this.speaking = false;
    this.silenceMs = 0;
    this.segmentStart = 0;
    this.context = null;
    this.stream = null;
    this.sourceNode = null;
    this.node = null;
    this.gain = null;
  }

  get fromLang() {
    return this.side === 'a' ? state.settings.langA : state.settings.langB;
  }

  get toLang() {
    return this.side === 'a' ? state.settings.langB : state.settings.langA;
  }

  async start() {
    if (this.active || this.starting) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Bu tarayıcı ses aygıtlarını desteklemiyor');
    }

    const generation = ++this.generation;
    this.starting = true;
    this.error = '';
    this.render();

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) {
      this.starting = false;
      this.render();
      throw new Error('Bu tarayıcı AudioContext desteklemiyor');
    }
    this.context = new AudioCtx({ latencyHint: 'interactive' });

    try {
      let stream;
      if (this.mode === 'display') {
        if (!navigator.mediaDevices.getDisplayMedia) {
          throw new Error('Bu tarayıcı sekme sesi paylaşımını desteklemiyor');
        }
        stream = await navigator.mediaDevices.getDisplayMedia({
          video: { frameRate: { max: 1 }, width: { max: 320 }, height: { max: 180 } },
          audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        });
        if (!stream.getAudioTracks().length) {
          stream.getTracks().forEach((track) => track.stop());
          throw new Error('Seçilen pencerede ses paylaşılmadı. “Sesi paylaş” seçeneğini işaretle veya loopback aygıtı seç.');
        }
      } else {
        const audio = {
          echoCancellation: this.kind === 'mic',
          noiseSuppression: this.kind === 'mic',
          autoGainControl: this.kind === 'mic',
        };
        if (this.deviceId) audio.deviceId = { exact: this.deviceId };
        stream = await navigator.mediaDevices.getUserMedia({ audio });
      }

      if (generation !== this.generation) {
        stream.getTracks().forEach((track) => track.stop());
        this.starting = false;
        this.cleanup();
        this.render();
        return;
      }

      this.stream = stream;
      this.stream.getTracks().forEach((track) => {
        track.addEventListener('ended', () => {
          if (this.active) this.stop();
        });
      });

      await this.context.audioWorklet.addModule('/pcm-worklet.js');
      this.sourceNode = this.context.createMediaStreamSource(this.stream);
      this.node = new AudioWorkletNode(this.context, 'pcm-processor');
      this.node.port.onmessage = (event) => this.onChunk(event.data);
      this.gain = this.context.createGain();
      this.gain.gain.value = 0;
      this.sourceNode.connect(this.node);
      this.node.connect(this.gain);
      this.gain.connect(this.context.destination);
      await this.context.resume();

      if (generation !== this.generation) {
        this.starting = false;
        this.cleanup();
        this.render();
        return;
      }

      this.sampleRate = this.context.sampleRate;
      this.active = true;
      this.starting = false;
      this.noise = 0.004;
      this.resetSegment();
      this.render();
      refreshDevices().catch(() => {});
      toast(`${this.label} dinliyor`);
    } catch (error) {
      if (generation !== this.generation) return;
      this.starting = false;
      this.active = false;
      this.cleanup();
      this.error = errorText(error);
      this.render();
      throw error;
    }
  }

  stop() {
    if (this.stopping) return;
    this.stopping = true;
    this.generation += 1;
    this.active = false;
    this.starting = false;
    this.level = 0;
    this.resetSegment();
    this.cleanup();
    this.stopping = false;
    this.render();
  }

  cleanup() {
    try {
      this.node?.disconnect();
      this.sourceNode?.disconnect();
      this.gain?.disconnect();
    } catch {
      /* yoksay */
    }
    try {
      this.stream?.getTracks().forEach((track) => track.stop());
    } catch {
      /* yoksay */
    }
    try {
      this.context?.close();
    } catch {
      /* yoksay */
    }
    this.context = null;
    this.stream = null;
    this.node = null;
    this.sourceNode = null;
    this.gain = null;
  }

  resetSegment() {
    this.segment = [];
    this.preRoll = [];
    this.speaking = false;
    this.silenceMs = 0;
    this.segmentStart = 0;
  }

  onChunk({ samples, rms }) {
    if (!this.active || !samples) return;
    this.level = Number.isFinite(rms) ? rms : 0;
    this.updateMeter();

    if (state.ttsActive || Date.now() < state.ignoreUntil) {
      this.resetSegment();
      return;
    }

    const chunkMs = (samples.length / this.sampleRate) * 1000;
    const threshold = Math.max(0.006, this.noise * 3.0) * state.sensitivity;
    if (rms < Math.max(0.004, this.noise * 1.6)) {
      this.noise = this.noise * 0.985 + rms * 0.015;
    }

    if (!this.speaking) {
      this.preRoll.push(samples);
      if (this.preRoll.length > 6) this.preRoll.shift();
      if (rms > threshold) {
        this.speaking = true;
        this.segment = this.preRoll.slice();
        this.preRoll = [];
        this.silenceMs = 0;
        this.segmentStart = performance.now();
      }
      return;
    }

    this.segment.push(samples);
    if (rms > threshold) this.silenceMs = 0;
    else this.silenceMs += chunkMs;

    if (this.silenceMs > 700 || performance.now() - this.segmentStart > 12000) {
      this.finalize();
    }
  }

  finalize() {
    const chunks = this.segment;
    this.resetSegment();
    let total = 0;
    for (const chunk of chunks) total += chunk.length;
    if (total < this.sampleRate * 0.35) return;
    this.enqueue(encodeWav(chunks, this.sampleRate));
  }

  enqueue(wav) {
    this.pending += 1;
    this.render();
    const run = async () => {
      try {
        await this.send(wav);
      } catch (error) {
        const message = errorText(error);
        const isNew = message !== this.error;
        this.error = message;
        if (isNew) toast(message, { type: 'error', duration: 4500 });
      } finally {
        this.pending = Math.max(0, this.pending - 1);
        this.render();
      }
    };
    this.queue = this.queue.then(run).catch(() => {});
  }

  async send(wav) {
    const from = this.fromLang;
    const to = this.toLang;
    const data = await api(`/api/transcribe?lang=${encodeURIComponent(from)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'audio/wav' },
      body: wav,
    });
    this.error = '';
    if (!data.text) return;
    const turn = addTurn(this.side, data.text, from, to, data.ms || 0);
    await translateTurn(turn);
  }

  updateMeter() {
    const meter = $(this.kind === 'mic' ? '#micMeter' : '#sysMeter');
    if (meter) meter.style.setProperty('--level', String(Math.min(1, this.level * 10)));
  }

  render() {
    renderSource(this);
    renderStatus();
    renderRail();
  }
}

function encodeWav(chunks, sampleRate) {
  let total = 0;
  for (const chunk of chunks) total += chunk.length;

  const buffer = new ArrayBuffer(44 + total * 2);
  const view = new DataView(buffer);
  const writeString = (offset, value) => {
    for (let index = 0; index < value.length; index += 1) {
      view.setUint8(offset + index, value.charCodeAt(index));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + total * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, total * 2, true);

  let offset = 44;
  for (const chunk of chunks) {
    for (let index = 0; index < chunk.length; index += 1) {
      const sample = Math.max(-1, Math.min(1, chunk[index]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }
  return buffer;
}

/* ---------- devices ---------- */

async function refreshDevices() {
  if (!navigator.mediaDevices?.enumerateDevices) return;
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    state.devices = devices.filter((device) => device.kind === 'audioinput');
    renderDeviceSelects();
  } catch {
    /* izin yoksa sessizce geç */
  }
}

function renderDeviceSelects() {
  const mic = $('#micDevice');
  const sys = $('#sysDevice');
  if (!mic || !sys) return;

  mic.replaceChildren();
  const micDefault = document.createElement('option');
  micDefault.value = '';
  micDefault.textContent = 'Varsayılan mikrofon';
  mic.append(micDefault);
  state.devices.filter((device) => device.deviceId).forEach((device, index) => {
    const option = document.createElement('option');
    option.value = device.deviceId;
    option.textContent = device.label || `Mikrofon ${index + 1}`;
    mic.append(option);
  });
  if (!state.devices.length) {
    const option = document.createElement('option');
    option.disabled = true;
    option.textContent = 'Mikrofon izni verince aygıtlar görünür';
    mic.append(option);
  }

  sys.replaceChildren();
  const display = document.createElement('option');
  display.value = '__display__';
  display.textContent = 'Sekme / ekran sesi (paylaş)';
  sys.append(display);
  state.devices.filter((device) => device.deviceId).forEach((device, index) => {
    const option = document.createElement('option');
    option.value = device.deviceId;
    option.textContent = device.label || `Ses aygıtı ${index + 1}`;
    sys.append(option);
  });

  mic.value = state.sources.mic?.deviceId || '';
  sys.value = state.sources.system?.mode === 'display' ? '__display__' : (state.sources.system?.deviceId || '__display__');
}

async function changeSourceDevice(source, value) {
  const wasActive = source.active || source.starting;
  if (wasActive) source.stop();
  if (value === '__display__') {
    source.mode = 'display';
    source.deviceId = '';
  } else {
    source.mode = 'device';
    source.deviceId = value;
  }
  if (wasActive) {
    try {
      await source.start();
    } catch (error) {
      toast(errorText(error), { type: 'error', duration: 4500 });
    }
  }
}

/* ---------- actions ---------- */

function ensureReady() {
  if (!state.settings.hasKey && !isLocalEndpoint(state.settings.baseUrl)) {
    toast('Önce API anahtarını gir', { type: 'error' });
    openSettings();
    return false;
  }
  return true;
}

async function toggleSource(source) {
  if (source.active || source.starting) {
    source.stop();
    return;
  }
  if (!ensureReady()) return;
  state.lastError = '';
  try {
    await source.start();
  } catch (error) {
    toast(errorText(error), { type: 'error', duration: 5000 });
  }
}

function stopAllSources() {
  for (const source of Object.values(state.sources)) source.stop();
  stopSpeaking();
}

function retryTurn(turn) {
  if (turn.pending) return;
  turn.error = '';
  turn.pending = true;
  turn.translation = '';
  translateTurn(turn);
  scheduleRender();
}

function replayTurn(turn) {
  if (!turn.translation) return;
  queueSpeech(turn);
}

async function generateSummary() {
  if (state.summaryBusy) return;
  if (!state.turns.length) {
    toast('Önce bir konuşma başlat');
    return;
  }
  if (!ensureReady()) return;

  state.summaryBusy = true;
  state.lastError = '';
  renderRail();
  renderSummary();

  try {
    const data = await api('/api/summary', {
      method: 'POST',
      body: {
        turns: state.turns.map((turn) => ({ side: turn.side, text: turn.text, translation: turn.translation })),
        langA: state.settings.langA,
        langB: state.settings.langB,
      },
    });
    state.summary = data.summary || '';
    persistSession();
    toast('Özet hazır');
  } catch (error) {
    state.lastError = errorText(error);
    toast(state.lastError, { type: 'error', duration: 5000 });
  } finally {
    state.summaryBusy = false;
    renderRail();
    renderSummary();
  }
}

function exportMarkdown() {
  if (!state.turns.length) {
    toast('Dışa aktarılacak görüşme yok');
    return;
  }
  const a = getLanguage(state.settings.langA);
  const b = getLanguage(state.settings.langB);
  const lines = [
    '---',
    'title: Translater Go görüşmesi',
    `date: ${new Date(state.startedAt || Date.now()).toISOString()}`,
    `languages: ${a.code} -> ${b.code}`,
    `turns: ${state.turns.length}`,
    '---',
    '',
    '# Görüşme',
    '',
  ];
  for (const turn of state.turns) {
    const from = getLanguage(turn.from);
    const to = getLanguage(turn.to);
    lines.push(
      `## ${formatClock(turn.ts)} · ${turn.side === 'a' ? 'Mikrofon' : 'Bilgisayar sesi'} (${from.code.toUpperCase()})`,
      '',
      turn.text,
      '',
      `**${to.code.toUpperCase()}:** ${turn.translation || '—'}`,
      '',
    );
  }
  if (state.summary) lines.push('## Özet', '', state.summary, '');

  const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `translater-go-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.md`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  toast('Markdown indirildi');
}

function resetSession() {
  if (state.turns.length) {
    const ok = window.confirm('Bu görüşme kapatılsın mı? Döküm indirmediysen kaybolur.');
    if (!ok) return;
  }
  stopAllSources();
  state.turns = [];
  state.summary = '';
  state.startedAt = null;
  state.lastError = '';
  state.summaryBusy = false;
  persistSession();
  render({ scroll: 'bottom' });
  toast('Yeni görüşme');
}

function loadDemo() {
  if (state.turns.length) {
    const ok = window.confirm('Mevcut görüşmenin yerine örnek yüklensin mi?');
    if (!ok) return;
  }
  stopAllSources();
  const startedAt = Date.now() - 190000;
  const demo = [
    ['a', 'tr', 'en', 'Merhaba, toplantıya katıldığın için teşekkürler. Yeni entegrasyonu konuşalım mı?', 'Hi, thanks for joining. Shall we talk about the new integration?'],
    ['b', 'en', 'tr', 'Sure. I have about twenty minutes before my next call.', 'Tabii. Bir sonraki görüşmemden önce yaklaşık yirmi dakikam var.'],
    ['a', 'tr', 'en', 'Harika. Önce zaman çizelgesini netleştirelim. API tarafı cuma günü hazır olur mu?', "Great. Let's clarify the timeline first. Will the API side be ready by Friday?"],
    ['b', 'en', 'tr', 'The endpoints are ready, but we still need to test error handling and rate limits.', 'Uç noktalar hazır, ancak hata yönetimini ve hız limitlerini hâlâ test etmemiz gerekiyor.'],
    ['a', 'tr', 'en', 'Anladım. Testleri pazartesiye kadar tamamlayabiliriz. Riskli bir nokta görüyor musun?', 'Understood. We can finish the tests by Monday. Do you see any risky spots?'],
    ['b', 'en', 'tr', 'Only the retry logic. If the provider times out, we should fail gracefully instead of retrying forever.', 'Sadece yeniden deneme mantığı. Sağlayıcı zaman aşımına uğrarsa, sonsuza kadar denemek yerine düzgün biçimde vazgeçmeliyiz.'],
  ];
  state.turns = demo.map((entry, index) => ({
    id: uid(),
    side: entry[0],
    from: entry[1],
    to: entry[2],
    text: entry[3],
    translation: entry[4],
    ts: startedAt + index * 31000,
    sttMs: 760 + index * 40,
    trMs: 280,
    pending: false,
    error: '',
  }));
  state.summary = '';
  state.startedAt = startedAt;
  state.lastError = '';
  persistSession();
  render({ scroll: 'bottom' });
  toast('Örnek görüşme yüklendi');
}

/* ---------- settings ---------- */

function openSettings() {
  const settings = state.settings;
  $('#setBaseUrl').value = settings.baseUrl;
  $('#setApiKey').value = '';
  $('#setApiKey').type = 'password';
  $('#setApiKey').placeholder = settings.hasKey ? `Kayıtlı anahtar ${settings.keyHint}` : 'sk-…';
  $('#keyHintText').textContent = settings.hasKey
    ? `Kayıtlı anahtar: ${settings.keyHint}. Yeni anahtar yazmazsan korunur.`
    : 'Go sunucusunda, yalnızca bu kullanıcının okuyabileceği bir dosyada saklanır.';
  $('#setChatModel').value = settings.chatModel;
  $('#setSttModel').value = settings.sttModel;
  $('#setSttBaseUrl').value = settings.sttBaseUrl || '';
  $('#setTemperature').value = String(settings.temperature);
  $('#tempOut').textContent = Number(settings.temperature).toFixed(1);
  $('#setTts').checked = Boolean(settings.tts);
  $('#setTtsRate').value = String(settings.ttsRate);
  $('#ttsRateOut').textContent = Number(settings.ttsRate).toFixed(1);
  $('#setSaveHistory').checked = state.saveHistory;
  $('#setSensitivity').value = String(state.sensitivity);
  $('#configPath').textContent = settings.configPath ? `Ayar dosyası: ${settings.configPath}` : '';
  $('#btnClearKey').disabled = !settings.hasKey;
  $('#testResult').textContent = '';
  $('#testResult').className = 'test-result';
  $('#settingsDialog').showModal();
}

function settingsBodyFromForm() {
  const body = {
    baseUrl: $('#setBaseUrl').value.trim(),
    chatModel: $('#setChatModel').value.trim(),
    sttModel: $('#setSttModel').value.trim(),
    sttBaseUrl: $('#setSttBaseUrl').value.trim(),
    temperature: Number($('#setTemperature').value),
    tts: $('#setTts').checked,
    ttsRate: Number($('#setTtsRate').value),
  };
  const key = $('#setApiKey').value.trim();
  if (key) body.apiKey = key;
  return body;
}

async function saveSettingsFromForm(event) {
  event.preventDefault();
  const body = settingsBodyFromForm();
  if (!body.baseUrl) {
    toast('Base URL gerekli', { type: 'error' });
    $('#setBaseUrl').focus();
    return;
  }
  if (!body.chatModel || !body.sttModel) {
    toast('Model adları gerekli', { type: 'error' });
    return;
  }

  try {
    const updated = await api('/api/settings', { method: 'POST', body });
    state.settings = updated;
    state.lastError = '';
    state.saveHistory = $('#setSaveHistory').checked;
    state.sensitivity = Number($('#setSensitivity').value) || 1;
    localStorage.setItem(HISTORY_KEY, state.saveHistory ? '1' : '0');
    localStorage.setItem(SENSITIVITY_KEY, String(state.sensitivity));
    if (!state.saveHistory) localStorage.removeItem(SESSION_KEY);
    $('#settingsDialog').close();
    render();
    toast('Ayarlar kaydedildi');
  } catch (error) {
    toast(errorText(error), { type: 'error', duration: 5000 });
  }
}

async function testConnection() {
  const result = $('#testResult');
  const button = $('#btnTest');
  button.disabled = true;
  result.textContent = 'Test ediliyor…';
  result.className = 'test-result';
  try {
    const data = await api('/api/test', { method: 'POST', body: settingsBodyFromForm() });
    if (data.ok) {
      result.textContent = `Bağlı · ${data.ms} ms`;
      result.className = 'test-result is-ok';
    } else {
      result.textContent = data.hint ? `${data.error} — ${data.hint}` : data.error;
      result.className = 'test-result is-err';
    }
  } catch (error) {
    result.textContent = errorText(error);
    result.className = 'test-result is-err';
  } finally {
    button.disabled = false;
  }
}

async function clearApiKey() {
  const ok = window.confirm('Kayıtlı API anahtarı silinsin mi?');
  if (!ok) return;
  try {
    state.settings = await api('/api/settings', { method: 'POST', body: { clearKey: true } });
    $('#setApiKey').value = '';
    $('#setApiKey').placeholder = 'sk-…';
    $('#keyHintText').textContent = 'Go sunucusunda, yalnızca bu kullanıcının okuyabileceği bir dosyada saklanır.';
    $('#btnClearKey').disabled = true;
    render();
    toast('API anahtarı silindi');
  } catch (error) {
    toast(errorText(error), { type: 'error' });
  }
}

async function patchSettings(patch) {
  const next = { ...state.settings, ...patch };
  const body = {
    baseUrl: next.baseUrl,
    chatModel: next.chatModel,
    sttModel: next.sttModel,
    sttBaseUrl: next.sttBaseUrl || '',
    temperature: next.temperature,
    langA: next.langA,
    langB: next.langB,
    tts: next.tts,
    ttsRate: next.ttsRate,
  };
  const updated = await api('/api/settings', { method: 'POST', body });
  state.settings = updated;
  render();
  return updated;
}

/* ---------- language picker ---------- */

function openLanguagePicker(side) {
  state.langSide = side;
  $('#langTitle').textContent = side === 'a' ? 'Senin dilin' : 'Karşı tarafın dili';
  $('#langSearch').value = '';
  renderLanguageList();
  $('#langDialog').showModal();
  setTimeout(() => $('#langSearch').focus(), 30);
}

function renderLanguageList() {
  const query = $('#langSearch').value.trim().toLocaleLowerCase('tr');
  const selected = state.langSide === 'a' ? state.settings.langA : state.settings.langB;
  const list = $('#langList');
  list.replaceChildren();

  const filtered = LANGUAGES.filter((language) => {
    if (!query) return true;
    return language.name.toLocaleLowerCase('tr').includes(query)
      || language.tr.toLocaleLowerCase('tr').includes(query)
      || language.en.toLowerCase().includes(query)
      || language.code.includes(query);
  });

  if (!filtered.length) {
    const empty = document.createElement('p');
    empty.className = 'lang-empty';
    empty.textContent = 'Eşleşen dil bulunamadı.';
    list.append(empty);
    return;
  }

  for (const language of filtered) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `lang-item${language.code === selected ? ' is-selected' : ''}`;
    button.setAttribute('role', 'option');
    button.setAttribute('aria-selected', String(language.code === selected));
    button.title = `${language.tr} · ${language.en}`;

    const code = span('lang-item-code', language.code.toUpperCase());
    const name = span('lang-item-name', language.name);
    name.dir = 'auto';
    button.append(code, name);
    if (language.code === selected) button.append(icon('check'));
    button.addEventListener('click', () => chooseLanguage(state.langSide, language.code));
    list.append(button);
  }
}

async function chooseLanguage(side, code) {
  if (side === 'a') state.settings.langA = code;
  else state.settings.langB = code;
  $('#langDialog').close();
  render();
  if (state.settings.langA === state.settings.langB) toast('İki taraf için aynı dili seçtin');
  try {
    await patchSettings({ langA: state.settings.langA, langB: state.settings.langB });
  } catch (error) {
    toast(errorText(error), { type: 'error' });
  }
}

async function swapLanguages() {
  const { langA, langB } = state.settings;
  state.settings.langA = langB;
  state.settings.langB = langA;
  render();
  try {
    await patchSettings({ langA: state.settings.langA, langB: state.settings.langB });
  } catch (error) {
    toast(errorText(error), { type: 'error' });
  }
}

/* ---------- typing ---------- */

function toggleTypebar(force) {
  const bar = $('#typebar');
  const open = typeof force === 'boolean' ? force : bar.hidden;
  bar.hidden = !open;
  if (open) setTimeout(() => $('#typeInput').focus(), 20);
}

function submitTyped(event) {
  event.preventDefault();
  const input = $('#typeInput');
  const text = input.value.trim();
  if (!text) return;
  if (!ensureReady()) return;

  const side = $('#typeSide').value === 'b' ? 'b' : 'a';
  const from = side === 'a' ? state.settings.langA : state.settings.langB;
  const to = side === 'a' ? state.settings.langB : state.settings.langA;
  input.value = '';
  const turn = addTurn(side, text, from, to);
  translateTurn(turn);
  input.focus();
  render({ scroll: 'bottom' });
}

/* ---------- misc UI ---------- */

function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.append(use);
  return svg;
}

function toast(message, { type = 'info', duration = 3200 } = {}) {
  const stack = $('#toasts');
  const element = document.createElement('div');
  element.className = `toast${type === 'error' ? ' is-error' : ''}`;
  if (type === 'error') element.append(icon('alert'));
  const text = document.createElement('span');
  text.textContent = message;
  element.append(text);
  stack.append(element);
  setTimeout(() => {
    element.style.opacity = '0';
    element.style.transition = 'opacity .2s ease';
    setTimeout(() => element.remove(), 220);
  }, duration);
}

async function copyText(text) {
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    toast('Panoya kopyalandı');
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    try {
      document.execCommand('copy');
      toast('Panoya kopyalandı');
    } catch {
      toast('Kopyalanamadı', { type: 'error' });
    }
    area.remove();
  }
}

function showSupportNotice() {
  const notice = $('#supportNotice');
  const text = $('#supportNoticeText');
  if (!navigator.mediaDevices?.getUserMedia) {
    text.textContent = 'Bu tarayıcı ses aygıtlarını desteklemiyor. Chrome veya Edge kullan.';
  } else if (!window.isSecureContext) {
    text.textContent = 'Mikrofon erişimi için sayfanın localhost veya https üzerinden açılması gerekir.';
  } else if (!(window.AudioContext || window.webkitAudioContext)) {
    text.textContent = 'Bu tarayıcı AudioContext desteklemiyor. Chrome veya Edge kullan.';
  } else {
    return;
  }
  notice.hidden = false;
}

/* ---------- events ---------- */

function bindEvents() {
  $('#btnSettings').addEventListener('click', openSettings);
  $('#btnStatus').addEventListener('click', openSettings);
  $('#settingsForm').addEventListener('submit', saveSettingsFromForm);
  $('#btnTest').addEventListener('click', testConnection);
  $('#btnClearKey').addEventListener('click', clearApiKey);

  $('#btnToggleKey').addEventListener('click', () => {
    const input = $('#setApiKey');
    const showing = input.type === 'text';
    input.type = showing ? 'password' : 'text';
    $('#btnToggleKey').setAttribute('aria-label', showing ? 'Anahtarı göster' : 'Anahtarı gizle');
    $('#btnToggleKey').querySelector('use')?.setAttribute('href', showing ? '#i-eye' : '#i-eye-off');
  });

  $('#setTemperature').addEventListener('input', (event) => {
    $('#tempOut').textContent = Number(event.target.value).toFixed(1);
  });
  $('#setTtsRate').addEventListener('input', (event) => {
    $('#ttsRateOut').textContent = Number(event.target.value).toFixed(1);
  });

  $('#btnRail').addEventListener('click', () => setRail(!state.railOpen));
  $('#btnRailClose').addEventListener('click', () => setRail(false));
  $('#railBackdrop').addEventListener('click', () => setRail(false));
  window.addEventListener('resize', applyRail);

  $('#btnTts').addEventListener('click', async () => {
    const next = !state.settings.tts;
    state.settings.tts = next;
    if (!next) stopSpeaking();
    render();
    try {
      await patchSettings({ tts: next });
    } catch (error) {
      state.settings.tts = !next;
      render();
      toast(errorText(error), { type: 'error' });
    }
  });

  $('#langA').addEventListener('click', () => openLanguagePicker('a'));
  $('#langB').addEventListener('click', () => openLanguagePicker('b'));
  $('#btnSwap').addEventListener('click', swapLanguages);
  $('#langSearch').addEventListener('input', renderLanguageList);

  $('#micToggle').addEventListener('click', () => toggleSource(state.sources.mic));
  $('#sysToggle').addEventListener('click', () => toggleSource(state.sources.system));
  $('#micDevice').addEventListener('change', (event) => changeSourceDevice(state.sources.mic, event.target.value));
  $('#sysDevice').addEventListener('change', (event) => changeSourceDevice(state.sources.system, event.target.value));
  $('#micRefresh').addEventListener('click', refreshDevices);
  $('#sysRefresh').addEventListener('click', refreshDevices);

  $('#btnType').addEventListener('click', () => toggleTypebar());
  $('#btnTypeClose').addEventListener('click', () => toggleTypebar(false));
  $('#typebar').addEventListener('submit', submitTyped);

  $('#btnNew').addEventListener('click', resetSession);
  $('#btnExport').addEventListener('click', exportMarkdown);
  $('#btnSummary').addEventListener('click', generateSummary);
  $('#btnStartMic').addEventListener('click', () => toggleSource(state.sources.mic));
  $('#btnDemo').addEventListener('click', loadDemo);

  $('#btnClearData').addEventListener('click', () => {
    const ok = window.confirm('Tarayıcıdaki görüşme ve ayar tercihleri silinsin mi?');
    if (!ok) return;
    stopAllSources();
    localStorage.removeItem(SESSION_KEY);
    state.turns = [];
    state.summary = '';
    state.startedAt = null;
    state.lastError = '';
    persistSession();
    $('#settingsDialog').close();
    render();
    toast('Tarayıcıdaki görüşme silindi');
  });

  $('#turnList').addEventListener('click', (event) => {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const turn = state.turns.find((item) => item.id === button.dataset.id);
    if (!turn) return;
    if (button.dataset.action === 'retry') retryTurn(turn);
    if (button.dataset.action === 'replay') replayTurn(turn);
    if (button.dataset.action === 'copy') copyText(turn.translation);
  });

  $('#summaryBody').addEventListener('click', (event) => {
    if (event.target.closest('[data-copy-summary]')) copyText(state.summary);
  });

  for (const button of document.querySelectorAll('[data-close]')) {
    button.addEventListener('click', () => button.closest('dialog')?.close());
  }
  for (const dialog of document.querySelectorAll('dialog')) {
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) dialog.close();
    });
  }

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (document.querySelector('dialog[open]')) return;
    stopAllSources();
    if (state.railOpen && window.matchMedia('(max-width: 1099px)').matches) setRail(false);
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopSpeaking();
    for (const source of Object.values(state.sources)) {
      if (source.active) source.context?.resume().catch(() => {});
    }
  });

  navigator.mediaDevices?.addEventListener?.('devicechange', () => {
    refreshDevices().catch(() => {});
  });

  window.addEventListener('beforeunload', persistSession);
}

async function init() {
  try {
    state.settings = await api('/api/settings');
  } catch (error) {
    state.settings = {
      baseUrl: 'https://api.openai.com',
      chatModel: 'gpt-4o-mini',
      sttModel: 'whisper-1',
      sttBaseUrl: '',
      temperature: 0.2,
      langA: 'tr',
      langB: 'en',
      tts: true,
      ttsRate: 1,
      hasKey: false,
      keyHint: '',
      configPath: '',
    };
    toast(errorText(error), { type: 'error', duration: 6000 });
  }

  state.sources = {
    mic: new AudioSource('mic'),
    system: new AudioSource('system'),
  };
  renderDeviceSelects();

  const saved = loadSession();
  if (saved) {
    state.turns = saved.turns;
    state.summary = saved.summary;
    state.startedAt = saved.startedAt;
  }

  state.railOpen = window.matchMedia('(min-width: 1100px)').matches;
  bindEvents();
  render({ scroll: 'bottom' });
  updateClock();
  setInterval(updateClock, 1000);
  showSupportNotice();
  refreshDevices().catch(() => {});
}

init();
