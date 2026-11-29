// ==UserScript==
// @name         MyMAX Mod
// @namespace    http://tampermonkey.net/
// @version      1.8.3
// @description  Клиентская модификация web.max.ru: тема Telegram Night, мультиаккаунт с сохранением сессий, антиудаление, обложки профиля и @юзернеймы
// @match        *://*.max.ru/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  // Вставьте сюда ссылку на общий raw JSON-реестр (например GitHub Gist Raw URL),
  // чтобы ВСЕ пользователи с вашим модом автоматически видели @юзернеймы, галочки, цветные ники и TikTok-баннеры.
  const DEFAULT_REMOTE_REGISTRY_URL = '';

  const ARCHIVE_KEY = 'mymax_del_archive';
  const PERSISTED_DELETED_KEY = 'mymax_chat_deleted_msgs';
  const BOOKMARKS_KEY = 'mymax_bookmarks';
  const LOCAL_COSMETICS_KEY = 'mymax_local_cosmetics';
  const REMOTE_COSMETICS_KEY = 'mymax_remote_cosmetics';
  const SHARED_PROFILES_KEY = 'mymax_shared_profiles';
  const MY_PROFILE_KEY = 'mymax_my_profile';
  const GHOST_READ_MAP_KEY = 'mymax_ghost_read_map';
  const BUILTIN_DISCOVERED_KEY = 'mymax_builtin_discovered_v2';
  const WALLPAPER_MEDIA_KEY = 'chat_wallpaper';
  const CUSTOM_FONT_MEDIA_KEY = 'custom_font';
  const PROFILE_AVATAR_MEDIA_KEY = 'profile_avatar';
  const MAX_ARCHIVE_ITEMS = 60;
  const MAX_PERSISTED_DELETED = 600;
  const LIVE_CACHE_KEY = 'mymax_live_msg_cache_v1';
  const MAX_LIVE_CACHE = 1500;

  try { localStorage.removeItem('mymax_builtin_discovered'); } catch {}

  const FONT_PRESETS = {
    default: {
      label: 'Стандартный',
      css: '',
      gf: ''
    },
    minecraft: {
      label: 'Minecraft (Пиксельный)',
      css: '"Press Start 2P", "Minecraft", monospace',
      gf: 'Press+Start+2P'
    },
    comfortaa: {
      label: 'Округлый (Comfortaa)',
      css: '"Comfortaa", sans-serif',
      gf: 'Comfortaa:wght@400;600;700'
    },
    mono: {
      label: 'Моноширинный (JetBrains Mono)',
      css: '"JetBrains Mono", monospace',
      gf: 'JetBrains+Mono:wght@400;600;700'
    },
    rubik: {
      label: 'Геометрический (Rubik)',
      css: '"Rubik", sans-serif',
      gf: 'Rubik:wght@400;500;700'
    },
    serif: {
      label: 'Книжный (Serif)',
      css: 'Georgia, "Times New Roman", serif',
      gf: ''
    },
    custom: {
      label: 'Свой шрифт (.ttf / .otf)',
      css: '"MyMAXCustomFont", sans-serif',
      gf: ''
    }
  };

  // Встроенные значки по номеру телефона (видны всем пользователям мода)
  const BUILTIN_PHONE_COSMETICS = {
    '79026358321': {
      badge: 'blue',
      title: '',
      bio: 'Подтверждённый аккаунт (MyMAX Mod)'
    },
    '79015511965': {
      badge: 'gold',
      title: 'VIP',
      bio: 'Второй аккаунт (MyMAX Mod)'
    }
  };

  function normalizePhone(raw) {
    let digits = String(raw || '').replace(/\D+/g, '');
    if (digits.length === 11 && digits.startsWith('8')) {
      digits = '7' + digits.slice(1);
    }
    return digits;
  }

  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed ?? fallback;
    } catch {
      return fallback;
    }
  }

  function saveJSON(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch {
      // Игнорируем переполнение localStorage
    }
  }

  // Синхронизация оформления между профилями/аккаунтами в Android APK
  try {
    const bridge = window.MyMAXAndroidBridge;
    if (bridge?.getSharedThemeJson && localStorage.getItem('mymax_tgtheme') === null) {
      const savedTheme = JSON.parse(bridge.getSharedThemeJson() || '{}');
      if (savedTheme && typeof savedTheme === 'object') {
        if (savedTheme.tgTheme !== undefined) localStorage.setItem('mymax_tgtheme', savedTheme.tgTheme ? '1' : '0');
        if (savedTheme.tgAccent) localStorage.setItem('mymax_tg_accent', savedTheme.tgAccent);
        if (savedTheme.tgWallpaper) localStorage.setItem('mymax_tg_wallpaper', savedTheme.tgWallpaper);
        if (savedTheme.tgWallDim !== undefined) localStorage.setItem('mymax_tg_walldim', String(savedTheme.tgWallDim));
        if (savedTheme.fontSize !== undefined) localStorage.setItem('mymax_font_size', String(savedTheme.fontSize));
        if (savedTheme.fontFamily) localStorage.setItem('mymax_font_family', savedTheme.fontFamily);
        if (savedTheme.bubbleRadius !== undefined) localStorage.setItem('mymax_bubble_radius', String(savedTheme.bubbleRadius));
      }
    }
  } catch {}

  const state = {
    antiDelete: localStorage.getItem('mymax_antidel') !== '0',
    askOnDelete: localStorage.getItem('mymax_askdel') !== '0',
    antiEdit: localStorage.getItem('mymax_antiedit') !== '0',
    tgTheme: localStorage.getItem('mymax_tgtheme') === '1',
    tgAccent: localStorage.getItem('mymax_tg_accent') || 'blue',
    tgWallpaper: localStorage.getItem('mymax_tg_wallpaper') || 'pattern',
    tgWallDim: (() => {
      const v = localStorage.getItem('mymax_tg_walldim');
      return v === null ? 35 : Math.max(0, Math.min(80, Number(v) || 0));
    })(),
    fontSize: Number(localStorage.getItem('mymax_font_size') || 0),
    fontFamily: localStorage.getItem('mymax_font_family') || 'default',
    bubbleRadius: (() => {
      const v = localStorage.getItem('mymax_bubble_radius');
      return v === null ? 16 : Math.max(8, Math.min(22, Number(v) || 16));
    })(),
    compactList: localStorage.getItem('mymax_compact_list') === '1',
    confirmCalls: localStorage.getItem('mymax_confirm_calls') === '1',
    hidePhone: localStorage.getItem('mymax_hide_phone') !== '0',
    blockTelemetry: localStorage.getItem('mymax_notel') !== '0',
    hideOnline: localStorage.getItem('mymax_noonline') === '1',
    ghostRead: localStorage.getItem('mymax_ghost') === '1',
    privacyBlur: localStorage.getItem('mymax_privacy_blur') === '1',
    dblClickCopy: localStorage.getItem('mymax_dblclick_copy') !== '0',
    showQuickBtn: (localStorage.getItem('mymax_quick_btn') ?? (window.innerWidth <= 900 ? '0' : '1')) === '1',
    ghostOutOpcodes: [50, 65],

    // Профиль, юзернейм и админка
    myProfile: loadJSON(MY_PROFILE_KEY, { name: '', username: '', bio: '' }),
    adminUnlocked: localStorage.getItem('mymax_admin_unlocked') !== '0',
    adminPin: localStorage.getItem('mymax_admin_pin') || '7777',
    remoteRegistryUrl: localStorage.getItem('mymax_remote_reg_url') || DEFAULT_REMOTE_REGISTRY_URL,
    localCosmetics: loadJSON(LOCAL_COSMETICS_KEY, {}),
    remoteCosmetics: loadJSON(REMOTE_COSMETICS_KEY, {}),
    sharedProfiles: (() => {
      try {
        const b = window.MyMAXAndroidBridge;
        if (b?.getSharedProfilesJson) {
          const parsed = JSON.parse(b.getSharedProfilesJson() || '{}');
          if (parsed && typeof parsed === 'object') return parsed;
        }
      } catch {}
      return loadJSON(SHARED_PROFILES_KEY, {});
    })(),
    builtinDiscovered: loadJSON(BUILTIN_DISCOVERED_KEY, { byId: {}, byName: {}, selfPhone: '' }),
    ghostReadMap: loadJSON(GHOST_READ_MAP_KEY, {}),

    activeTab: 'profile',
    settingsOpen: false,
    profileOpen: false,
    profileFeedTab: 'posts',
    wantOpenModOnSettings: false,
    logs: [],
    archive: Array.isArray(loadJSON(ARCHIVE_KEY, [])) ? loadJSON(ARCHIVE_KEY, []) : [],
    persistedDeleted: (() => {
      const raw = loadJSON(PERSISTED_DELETED_KEY, []);
      if (!Array.isArray(raw)) return [];
      const cleaned = raw.filter((item) => {
        if (!item || typeof item.text !== 'string') return false;
        const t = item.text.trim();
        if (!t || /^\d{1,2}[:.]\d{2}$/.test(t)) return false;
        return true;
      });
      if (cleaned.length !== raw.length) saveJSON(PERSISTED_DELETED_KEY, cleaned);
      return cleaned;
    })(),
    bookmarks: Array.isArray(loadJSON(BOOKMARKS_KEY, [])) ? loadJSON(BOOKMARKS_KEY, []) : []
  };

  let lastMessageRowEl = null;
  let pendingSnapshot = null;
  let lastSelfDeleteAt = 0;
  const seenMessageState = new WeakMap();
  const blobUrlCache = new Map(); // key -> { url, mediaType: 'image' | 'video' }

  // ==================== INDEXEDDB ХРАНИЛИЩЕ ДЛЯ ФОТО И КОРОТКИХ ВИДЕО БАННЕРА ====================

  const MEDIA_DB_NAME = 'MyMAXMediaDB';
  const MEDIA_STORE = 'banners';

  function openMediaDB() {
    return new Promise((resolve, reject) => {
      if (!window.indexedDB) return reject(new Error('IndexedDB unavailable'));
      const req = indexedDB.open(MEDIA_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(MEDIA_STORE)) {
          db.createObjectStore(MEDIA_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function saveBannerMedia(key, file) {
    if (!file) return null;
    if (file.size > 15 * 1024 * 1024) {
      showToast('Файл слишком большой (максимум 15 МБ)');
      return null;
    }
    const mediaType = file.type && file.type.startsWith('video/') ? 'video' : 'image';
    const url = URL.createObjectURL(file);
    const old = blobUrlCache.get(key);
    if (old?.url && old.url.startsWith('blob:')) URL.revokeObjectURL(old.url);
    blobUrlCache.set(key, { url, mediaType });

    try {
      const db = await openMediaDB();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(MEDIA_STORE, 'readwrite');
        tx.objectStore(MEDIA_STORE).put({ blob: file, mediaType }, key);
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
    } catch (err) {
      console.warn('[MyMAX] IndexedDB save fallback:', err);
    }
    return { url, mediaType };
  }

  async function deleteBannerMedia(key) {
    const old = blobUrlCache.get(key);
    if (old?.url && old.url.startsWith('blob:')) URL.revokeObjectURL(old.url);
    blobUrlCache.delete(key);
    try {
      const db = await openMediaDB();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(MEDIA_STORE, 'readwrite');
        tx.objectStore(MEDIA_STORE).delete(key);
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      // Игнорируем
    }
  }

  function getOwnPhoneDigits() {
    const fromBuiltin = normalizePhone(state.builtinDiscovered?.selfPhone || '');
    if (fromBuiltin) return fromBuiltin;
    try { return normalizePhone(localStorage.getItem('mymax_own_phone') || ''); } catch { return ''; }
  }

  // Имя файла в общем хранилище должно быть уникальным для аккаунта: кириллица в имени раньше превращалась в «_____» и баннеры разных аккаунтов затирали друг друга
  function getSharedMediaSuffix(key) {
    const phone = normalizePhone(state.builtinDiscovered?.selfPhone || '');
    if (phone) return phone;
    if (selfUserId) return `u${selfUserId}`;
    let h = 5381;
    const src = String(key || 'own');
    for (let i = 0; i < src.length; i++) h = ((h * 33) ^ src.charCodeAt(i)) >>> 0;
    return `h${h.toString(36)}`;
  }

  function dropSharedMediaByUrl(url) {
    try {
      const bridge = window.MyMAXAndroidBridge;
      if (!bridge?.deleteSharedMedia || !url) return;
      const m = String(url).match(/^https:\/\/mymax-media\.local\/([a-zA-Z0-9._-]+)/);
      if (m) bridge.deleteSharedMedia(m[1]);
    } catch {}
  }

  function sharedMediaSeg(url) {
    const m = String(url || '').match(/^https:\/\/mymax-media\.local\/([a-zA-Z0-9._-]+)/);
    return m ? m[1] : '';
  }

  function isOwnerAdmin() {
    return normalizePhone(state.builtinDiscovered?.selfPhone || '') === '79026358321';
  }

  async function compressImageUrlToDataUrl(srcUrl) {
    return new Promise((resolve) => {
      try {
        const img = new Image();
        img.onload = () => {
          try {
            const maxSide = 720;
            const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
            const c = document.createElement('canvas');
            c.width = Math.max(1, Math.round(img.width * scale));
            c.height = Math.max(1, Math.round(img.height * scale));
            c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
            resolve(c.toDataURL('image/jpeg', 0.72));
          } catch { resolve(''); }
        };
        img.onerror = () => resolve('');
        img.src = srcUrl;
      } catch { resolve(''); }
    });
  }

  async function exportBannerToSharedMedia(key, fileOrBlob) {
    if (!fileOrBlob) return { bannerUrl: '', bannerDataUrl: '', mime: '' };
    const mime = (fileOrBlob.type || '').toLowerCase() || 'image/jpeg';
    const dataUrl = await new Promise((resolve) => {
      try {
        const rd = new FileReader();
        rd.onload = () => resolve(String(rd.result || ''));
        rd.onerror = () => resolve('');
        rd.readAsDataURL(fileOrBlob);
      } catch { resolve(''); }
    });
    if (!dataUrl) return { bannerUrl: '', bannerDataUrl: '', mime };

    try {
      const bridge = window.MyMAXAndroidBridge;
      const commaIdx = dataUrl.indexOf(',');
      if (bridge?.saveSharedMediaBase64 && commaIdx > 0) {
        const b64 = dataUrl.slice(commaIdx + 1);
        const ownSuffix = getSharedMediaSuffix(key);
        const sharedUrl = bridge.saveSharedMediaBase64(`banner_${ownSuffix}`, mime, b64);
        if (sharedUrl) return { bannerUrl: sharedUrl, bannerDataUrl: '', mime };
      }
    } catch {}

    // Fallback для браузера (без AndroidBridge): GIF храним напрямую без canvas чтобы не потерять анимацию
    if (mime === 'image/gif') {
      return { bannerUrl: '', bannerDataUrl: dataUrl, mime };
    }
    if (mime.startsWith('image/')) {
      const compressed = await compressImageUrlToDataUrl(dataUrl);
      return { bannerUrl: '', bannerDataUrl: compressed || dataUrl, mime };
    }
    return { bannerUrl: '', bannerDataUrl: '', mime };
  }

  function findOwnLocalCosmeticKey() {
    const ownPhone = getOwnPhoneDigits();
    const candidates = [
      ownPhone ? `phone:${ownPhone}` : '',
      selfUserId ? `id:${selfUserId}` : '',
      normalizeKey(state.myProfile.name || ''),
      normalizeKey(detectOwnMaxName() || ''),
      state.myProfile.username ? `@${normalizeKey(state.myProfile.username)}` : '',
      normalizeKey(state.myProfile.username || ''),
      'my_profile'
    ].filter(Boolean);
    for (const k of candidates) {
      if (state.localCosmetics[k]) return k;
    }
    // Запись с моим телефоном/ID (после переименования). Записи других людей из админки сюда НЕ попадают.
    for (const [k, val] of Object.entries(state.localCosmetics)) {
      if (!val) continue;
      if (ownPhone && normalizePhone(val.phone) === ownPhone) return k;
      if (selfUserId && String(val.userId || '') === selfUserId) return k;
    }
    return '';
  }

  function findOwnLocalCosmeticEntry() {
    const k = findOwnLocalCosmeticKey();
    return k ? state.localCosmetics[k] : {};
  }

  function persistOwnBannerPatch(src) {
    const k = findOwnLocalCosmeticKey();
    if (!k || !state.localCosmetics[k] || !src) return;
    ['bannerMediaKey', 'bannerMediaType', 'bannerUrl', 'bannerDataUrl'].forEach((f) => {
      if (src[f] !== undefined) state.localCosmetics[k][f] = src[f];
    });
    saveJSON(LOCAL_COSMETICS_KEY, state.localCosmetics);
  }

  async function syncOwnProfileToShared() {
    const ownPhone = normalizePhone(state.builtinDiscovered?.selfPhone || '');
    if (!ownPhone && !selfUserId) return;
    refreshSharedProfilesFromBridge();
    const localOwn = { ...findOwnLocalCosmeticEntry() };

    const getBlobByKey = async (bKey) => {
      try {
        const db = await openMediaDB();
        return await new Promise((resolve) => {
          const tx = db.transaction(MEDIA_STORE, 'readonly');
          const req = tx.objectStore(MEDIA_STORE).get(bKey);
          req.onsuccess = () => resolve(req.result?.blob || null);
          req.onerror = () => resolve(null);
        });
      } catch { return null; }
    };

    let targetMediaKey = localOwn.bannerMediaKey || '';
    if (!targetMediaKey && !localOwn.bannerUrl && !localOwn.bannerDataUrl && (!localOwn.bannerPreset || localOwn.bannerPreset === 'none')) {
      // Берём только баннер под МОИМ именем, а не первый попавшийся чужой из кеша
      const ownNameKeys = [state.myProfile.name, detectOwnMaxName()].map((n) => normalizeKey(n || '')).filter(Boolean);
      for (const nk of ownNameKeys) {
        if (blobUrlCache.has(`banner:${nk}`)) { targetMediaKey = `banner:${nk}`; break; }
      }
    }
    // Если локальный баннер-файл (GIF/фото/видео) ещё не выложен в общий mymax-media.local, мигрируем его туда
    if (targetMediaKey && (!localOwn.bannerUrl || !String(localOwn.bannerUrl).includes('mymax-media.local'))) {
      const blob = await getBlobByKey(targetMediaKey);
      if (blob) {
        const exp = await exportBannerToSharedMedia(targetMediaKey, blob);
        if (exp.bannerUrl) {
          localOwn.bannerMediaKey = targetMediaKey;
          localOwn.bannerMediaType = (blob.type || '').startsWith('video/') ? 'video' : 'image';
          localOwn.bannerUrl = exp.bannerUrl;
          localOwn.bannerDataUrl = '';
        } else if (exp.bannerDataUrl) {
          localOwn.bannerMediaKey = targetMediaKey;
          localOwn.bannerMediaType = 'image';
          localOwn.bannerDataUrl = exp.bannerDataUrl;
        }
        // Запоминаем результат миграции, чтобы не перекладывать файл через мост при каждом запуске
        persistOwnBannerPatch(localOwn);
      }
    }
    if (state.myProfile.username || state.myProfile.bio || localOwn.colorMode || (localOwn.bannerPreset && localOwn.bannerPreset !== 'none') || localOwn.bannerUrl || localOwn.bannerDataUrl) {
      publishOwnProfileToShared({
        ...localOwn,
        target: state.myProfile.name || detectOwnMaxName() || localOwn.target || '',
        username: state.myProfile.username || localOwn.username || '',
        bio: state.myProfile.bio || localOwn.bio || '',
        phone: ownPhone,
        userId: selfUserId
      });
    }
  }

  async function preloadAllBannerMedia() {
    try {
      const db = await openMediaDB();
      await new Promise((resolve) => {
        const tx = db.transaction(MEDIA_STORE, 'readonly');
        const store = tx.objectStore(MEDIA_STORE);
        const req = store.openCursor();
        req.onsuccess = (e) => {
          const cursor = e.target.result;
          if (!cursor) {
            resolve();
            return;
          }
          const val = cursor.value;
          if (val?.blob) {
            const ck = String(cursor.key);
            const prevCached = blobUrlCache.get(ck);
            if (prevCached?.url && prevCached.url.startsWith('blob:')) URL.revokeObjectURL(prevCached.url);
            const url = URL.createObjectURL(val.blob);
            blobUrlCache.set(ck, { url, mediaType: val.mediaType || 'image' });
          }
          cursor.continue();
        };
        req.onerror = () => resolve();
      });
      await syncOwnProfileToShared();
      scheduleSync();
    } catch {
      // Игнорируем
    }
  }

  const ACCENTS = {
    blue: { main: '#2AABEE', hover: '#40B8F5', outBg: '#255B9E', outTop: '#2E6FC2', soft: 'rgba(42, 171, 238, 0.16)' },
    violet: { main: '#8774E1', hover: '#9B89F0', outBg: '#4C3F8A', outTop: '#6452B3', soft: 'rgba(135, 116, 225, 0.18)' },
    emerald: { main: '#3FB984', hover: '#55CF9A', outBg: '#1F5B44', outTop: '#297859', soft: 'rgba(63, 185, 132, 0.18)' },
    rose: { main: '#E5578C', hover: '#F06FA0', outBg: '#8A2F55', outTop: '#B03E6C', soft: 'rgba(229, 87, 140, 0.18)' },
    amber: { main: '#F59E0B', hover: '#FBB234', outBg: '#8A5A06', outTop: '#B3770A', soft: 'rgba(245, 158, 11, 0.18)' }
  };

  const BANNER_PRESETS = {
    none: { label: 'Без баннера', css: '' },
    'tiktok-neon': {
      label: 'Неон',
      css: 'linear-gradient(125deg, #00f2ea 0%, #191638 48%, #ff0050 100%)'
    },
    'cyber-cyan': {
      label: 'Глубокий циан',
      css: 'linear-gradient(135deg, #0f2027 0%, #203a43 45%, #00d2ff 100%)'
    },
    'crimson-flame': {
      label: 'Закат',
      css: 'linear-gradient(135deg, #ff512f 0%, #dd2476 55%, #1e1326 100%)'
    },
    'midnight-gold': {
      label: 'Чёрное золото',
      css: 'linear-gradient(135deg, #141414 0%, #433212 52%, #f5c451 100%)'
    },
    'sakura-glow': {
      label: 'Розовый градиент',
      css: 'linear-gradient(135deg, #ff758c 0%, #ff7eb3 50%, #311d3f 100%)'
    }
  };

  const BADGE_PRESETS = {
    none: { label: 'Без значка', title: '', svg: '' },
    blue: {
      label: 'Синяя галочка',
      title: 'Подтверждённый профиль',
      svg: `<svg viewBox="0 0 24 24" width="15" height="15"><path fill="#3390ec" d="M12 2l2.4 1.9 3-.5 1.1 2.8 2.8 1.1-.5 3L22 12l-1.2 2.7.5 3-2.8 1.1-1.1 2.8-3-.5L12 22l-2.4-1.9-3 .5-1.1-2.8-2.8-1.1.5-3L2 12l1.2-2.7-.5-3 2.8-1.1 1.1-2.8 3 .5z"/><path fill="#fff" d="M10.4 15.6l-3.2-3.2 1.3-1.3 1.9 1.9 4.9-4.9 1.3 1.3z"/></svg>`
    },
    gold: {
      label: 'Золотой статус',
      title: 'VIP',
      svg: `<svg viewBox="0 0 24 24" width="15" height="15"><path fill="#f5b942" d="M12 2l2.4 1.9 3-.5 1.1 2.8 2.8 1.1-.5 3L22 12l-1.2 2.7.5 3-2.8 1.1-1.1 2.8-3-.5L12 22l-2.4-1.9-3 .5-1.1-2.8-2.8-1.1.5-3L2 12l1.2-2.7-.5-3 2.8-1.1 1.1-2.8 3 .5z"/><path fill="#1b1404" d="M10.4 15.6l-3.2-3.2 1.3-1.3 1.9 1.9 4.9-4.9 1.3 1.3z"/></svg>`
    },
    dev: {
      label: 'Разработчик',
      title: 'Разработчик',
      svg: `<svg viewBox="0 0 24 24" width="15" height="15"><circle cx="12" cy="12" r="10" fill="#8774e1"/><path fill="#fff" d="M13 6l-5 7h4l-1 5 5-7h-4z"/></svg>`
    },
    star: {
      label: 'Премиум',
      title: 'Премиум',
      svg: `<svg viewBox="0 0 24 24" width="15" height="15"><path fill="#5eb5f7" d="M12 2l2.9 6.2 6.8.9-5 4.8 1.2 6.8L12 17.4 6.1 20.7l1.2-6.8-5-4.8 6.8-.9z"/></svg>`
    },
    tiktok: {
      label: 'Creator',
      title: 'Creator',
      svg: `<svg viewBox="0 0 24 24" width="15" height="15"><circle cx="12" cy="12" r="10" fill="#111"/><circle cx="11.2" cy="11.5" r="8.5" fill="none" stroke="#00f2ea" stroke-width="1.4"/><circle cx="12.8" cy="12.5" r="8.5" fill="none" stroke="#ff0050" stroke-width="1.4"/><path fill="#fff" d="M10.4 15.5l-2.8-2.8 1.2-1.2 1.6 1.6 4.4-4.4 1.2 1.2z"/></svg>`
    }
  };

  function asElement(target) {
    return target instanceof Element ? target : target?.parentElement || null;
  }

  function isModElement(target) {
    const el = asElement(target);
    return !el || Boolean(el.closest('#mymax-settings-page, #mymax-profile-page, #mymax-peer-profile-card, .mymax-nav-profile-overlay, #mymax-del-modal-bg, #mymax-profile-modal-bg, #mymax-accounts-modal-bg, #mymax-auth-accounts-bar, #mymax-quick-btn, #mymax-toast, #mymax-tr-root'));
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function normalizeKey(str) {
    return String(str || '').trim().replace(/^@+/, '').toLowerCase();
  }

  const RESERVED_USERNAMES = new Set(['admin', 'administrator', 'support', 'moderator', 'mymax', 'mymaxmod', 'max', 'maxsupport', 'official', 'system', 'root', 'null', 'undefined']);

  function validateUsername(raw) {
    const clean = String(raw || '').trim().replace(/^@+/, '');
    if (!clean) return { ok: false, clean: '', error: 'Введите @юзернейм' };
    if (clean.length < 4) return { ok: false, clean, error: 'Минимум 4 символа' };
    if (clean.length > 32) return { ok: false, clean, error: 'Максимум 32 символа' };
    if (!/^[a-zA-Zа-яА-ЯёЁ0-9_]+$/.test(clean)) {
      return { ok: false, clean, error: 'Разрешены только русские/английские буквы, цифры и _' };
    }
    if (/^\d+$/.test(clean)) return { ok: false, clean, error: 'Юзернейм не может состоять только из цифр' };
    if (RESERVED_USERNAMES.has(clean.toLowerCase())) return { ok: false, clean, error: 'Это имя зарезервировано' };
    return { ok: true, clean, error: '' };
  }

  // ==================== ПОИСК, АНТИУДАЛЕНИЕ И АНТИ-РЕДАКТИРОВАНИЕ ====================

  function findMessageRow(target) {
    const startEl = asElement(target);
    if (!startEl || isModElement(startEl)) return null;
    if (startEl.closest('nav, aside')) return null;

    const directRow = startEl.closest('main .history .scrollListContent > [data-index], main .scrollListContent > [data-index]');
    if (directRow && !directRow.classList.contains('spacer')) return directRow;

    const listItem = startEl.closest('main [role="listitem"], .history [role="listitem"]');
    if (listItem) {
      const parentItem = listItem.closest('[data-index]');
      if (parentItem && !parentItem.closest('aside, nav')) return parentItem;
      return listItem;
    }

    let el = startEl;
    let bubble = null;
    for (let i = 0; i < 14 && el && el !== document.body; i++) {
      const style = window.getComputedStyle(el);
      if (style.position === 'fixed') return null;

      if (el.matches?.('[data-bubbles-variant], .bubble, .messageWrapper')) {
        bubble = el;
        break;
      }
      const rect = el.getBoundingClientRect();
      if (rect.height >= 24 && rect.height <= 2400 && /\b\d{1,2}:\d{2}\b/.test(el.innerText || '')) {
        bubble = el;
        break;
      }
      el = el.parentElement;
    }

    if (!bubble) return null;

    let row = bubble;
    while (row.parentElement && row.parentElement !== document.body) {
      const parent = row.parentElement;
      if (parent.classList.contains('scrollListContent')) return row;
      if (parent.matches?.('main, .history, .scrollListScrollable')) break;
      row = parent;
    }
    return bubble;
  }

  function extractMessageMeta(rowEl) {
    if (!rowEl) return { text: '(сообщение)', fullText: '(сообщение)', time: '', isOut: false, senderName: '' };
    const textNode = rowEl.querySelector('.bubbleContent [data-message-markup], .bubbleContent > span.text, [data-message-markup]');
    let raw = textNode ? (textNode.innerText || '') : '';
    if (!raw) {
      const contentBox = rowEl.querySelector('.bubbleContent, .bubble');
      if (contentBox) {
        const clone = contentBox.cloneNode(true);
        clone.querySelectorAll('.meta, .mymax-ayu-del, .mymax-edit-orig').forEach((n) => n.remove());
        raw = (clone.textContent || '').trim();
      }
    }
    if (/^\d{1,2}[:.]\d{2}$/.test(raw.trim())) raw = '';
    const clean = raw.replace(/\s+/g, ' ').trim();
    const fullText = raw.trim();
    const timeNode = rowEl.querySelector('.meta .text, .meta');
    const timeMatch = ((timeNode ? timeNode.innerText : rowEl.innerText) || '').match(/\b\d{1,2}:\d{2}\b/);
    const isOut = Boolean(rowEl.querySelector('.messageWrapper--isOut, .message--isOut, [data-bubbles-variant="outgoing"]'));
    const senderNode = !isOut ? rowEl.querySelector('span.name > span.text') : null;
    return {
      text: clean.slice(0, 140) || '(медиа / вложение)',
      fullText: fullText.slice(0, 2000) || clean.slice(0, 140) || '(медиа / вложение)',
      time: timeMatch ? timeMatch[0] : '',
      isOut,
      senderName: senderNode ? (senderNode.textContent || '').trim() : ''
    };
  }

  function getCurrentChatId() {
    const p = location.pathname || '';
    if (!p || p === '/' || p.startsWith('/:')) return '';
    return p.slice(1).split('/')[0];
  }

  function extractRowAnchor(el) {
    if (!el || el.classList?.contains('spacer') || el.dataset?.mymaxDeleted === '1') return '';
    const meta = extractMessageMeta(el);
    if (!meta.text || meta.text === '(медиа / вложение)') return '';
    return meta.text.slice(0, 60);
  }

  function getActiveChatTitle() {
    const header = document.querySelector('main .topbar, main header');
    if (!header) return 'Чат MAX';
    const nameEl = header.querySelector('span.name > span.text');
    if (nameEl) return (nameEl.textContent || '').trim().slice(0, 50) || 'Чат MAX';
    const raw = (header.innerText || '').split('\n').map((s) => s.trim()).find(Boolean);
    return (raw || 'Чат MAX').slice(0, 50);
  }

  const AYU_TRASH_SVG = `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>`;

  function decorateAsDeleted(el, restoredId = '') {
    if (!el) return;
    el.style.outline = '';
    el.style.height = '';
    el.style.maxHeight = '';
    el.style.transform = '';
    el.style.overflow = '';
    el.dataset.mymaxDeleted = '1';
    if (restoredId) el.dataset.mymaxRestoredId = restoredId;
    if (el.classList.contains('mymax-cloned-msg') || el.classList.contains('mymax-restored-msg')) {
      el.removeAttribute('data-index');
    }
    el.classList.add('mymax-deleted-msg');

    el.querySelectorAll('.messageControls, .spacer, .capsuleSeparator, .wrapper--group').forEach((c) => c.remove());
    el.querySelectorAll('[aria-expanded="true"]').forEach((n) => {
      n.setAttribute('aria-expanded', 'false');
      n.setAttribute('aria-controls', '');
    });

    if (!el.querySelector('.mymax-ayu-del')) {
      const marker = document.createElement('span');
      marker.className = 'mymax-ayu-del';
      marker.title = 'Удалённое сообщение';
      marker.innerHTML = AYU_TRASH_SVG;

      const metaText = el.querySelector('.meta--text') || el.querySelector('.meta');
      if (metaText) {
        const msgBox = el.querySelector('.message[style*="--metaWidth"]');
        if (msgBox) {
          const curW = parseInt(msgBox.style.getPropertyValue('--metaWidth') || '47', 10);
          if (Number.isFinite(curW) && !msgBox.dataset.mymaxMetaW) {
            msgBox.dataset.mymaxMetaW = '1';
            msgBox.style.setProperty('--metaWidth', `${curW + 16}px`);
          }
        }
        metaText.prepend(marker);
      } else {
        const bubbleHost = el.querySelector('.bubble') || el.querySelector('[data-bubbles-variant]') || el.querySelector('.messageWrapper') || el;
        marker.classList.add('mymax-ayu-del--float');
        bubbleHost.appendChild(marker);
      }
    }
  }

  function buildDeletedClone(rowEl) {
    // Если кликнули по .item — берём чистый wrapper вокруг role="listitem", чтобы не тащить .spacer и обёртки Svelte
    const wrapper = document.createElement('div');
    wrapper.className = 'item mymax-deleted-msg mymax-cloned-msg';
    const listItem = rowEl.matches?.('[role="listitem"]')
      ? rowEl.cloneNode(true)
      : (rowEl.querySelector('[role="listitem"]')?.cloneNode(true) || rowEl.cloneNode(true));
    listItem.style.outline = '';
    listItem.style.paddingTop = '2px';
    listItem.style.paddingBottom = '2px';
    wrapper.appendChild(listItem);
    decorateAsDeleted(wrapper);
    return wrapper;
  }

  function buildRawClone(rowEl) {
    const clone = rowEl.cloneNode(true);
    clone.style.outline = '';
    clone.querySelectorAll('.messageControls').forEach((c) => c.remove());
    clone.querySelectorAll('[aria-expanded="true"]').forEach((n) => {
      n.setAttribute('aria-expanded', 'false');
      n.setAttribute('aria-controls', '');
    });
    return clone;
  }

  function captureSnapshot(rowEl, source) {
    if (!rowEl || !rowEl.isConnected || rowEl.dataset?.mymaxDeleted === '1') return null;
    if (rowEl.classList?.contains('scrollListContent') || rowEl.classList?.contains('scrollListScrollable')) return null;

    const meta = extractMessageMeta(rowEl);
    const snap = {
      source,
      rowEl,
      parentEl: rowEl.parentElement,
      prevSibling: rowEl.previousElementSibling,
      nextSibling: rowEl.nextElementSibling,
      prevAnchor: extractRowAnchor(rowEl.previousElementSibling),
      nextAnchor: extractRowAnchor(rowEl.nextElementSibling),
      clone: buildDeletedClone(rowEl),
      rawClone: buildRawClone(rowEl),
      previewText: meta.text,
      fullText: meta.fullText,
      timeText: meta.time,
      isOut: meta.isOut,
      senderName: meta.senderName,
      chatId: getCurrentChatId(),
      chatTitle: getActiveChatTitle(),
      capturedAt: Date.now()
    };
    pendingSnapshot = snap;
    return snap;
  }

  function resolveSnapshotForDelete() {
    const expanded = document.querySelector('main [role="listitem"][aria-expanded="true"]');
    if (expanded) {
      const row = expanded.closest('[data-index]') || expanded;
      if (row && row.isConnected) return captureSnapshot(row, 'aria-expanded');
    }
    if (lastMessageRowEl && lastMessageRowEl.isConnected) {
      return captureSnapshot(lastMessageRowEl, 'lastMessageRow');
    }
    if (pendingSnapshot && Date.now() - pendingSnapshot.capturedAt < 30000) {
      return pendingSnapshot;
    }
    return null;
  }

  // Отслеживаем историю правок видимых сообщений (Анти-редактирование)
  function trackMessageEdits() {
    if (!state.antiEdit) return;
    document.querySelectorAll('main .history [data-index]').forEach((row) => {
      if (row.dataset.mymaxDeleted === '1') return;
      const textNode = row.querySelector('.bubbleContent span.text[data-message-markup]');
      if (!textNode) return;
      const curText = (textNode.innerText || '').trim();
      const timeText = (row.querySelector('.meta .text')?.innerText || '').trim();
      const prev = seenMessageState.get(row);
      if (!prev) {
        seenMessageState.set(row, { text: curText, time: timeText });
        return;
      }
      if (prev.time === timeText && prev.text && curText && prev.text !== curText) {
        const bubble = row.querySelector('.bubbleContent');
        if (bubble) {
          let histBox = bubble.querySelector('.mymax-edit-orig');
          if (!histBox) {
            histBox = document.createElement('div');
            histBox.className = 'mymax-edit-orig';
            bubble.appendChild(histBox);
          }
          const line = document.createElement('div');
          line.className = 'mymax-edit-orig-line';
          line.textContent = prev.text.slice(0, 140);
          histBox.appendChild(line);
        }
        prev.text = curText;
      }
    });
  }

  document.addEventListener('contextmenu', (e) => {
    const row = findMessageRow(e.target);
    if (row) {
      lastMessageRowEl = row;
      captureSnapshot(row, 'contextmenu');
      row.style.outline = '2px dashed #3390ec';
      setTimeout(() => { if (row) row.style.outline = ''; }, 1200);
    }
  }, true);

  document.addEventListener('pointerdown', (e) => {
    if (isModElement(e.target)) return;

    const row = findMessageRow(e.target);
    if (row) {
      lastMessageRowEl = row;
      captureSnapshot(row, 'pointerdown');
      return;
    }

    const actionBtn = asElement(e.target)?.closest('button, [role="menuitem"]');
    if (actionBtn) {
      const expanded = document.querySelector('main [role="listitem"][aria-expanded="true"]');
      if (expanded) {
        const expRow = expanded.closest('[data-index]') || expanded;
        if (expRow && expRow.isConnected) captureSnapshot(expRow, 'menu-action');
      } else if (lastMessageRowEl && lastMessageRowEl.isConnected) {
        captureSnapshot(lastMessageRowEl, 'modal-action');
      }
    }
  }, true);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !isModElement(e.target) && document.querySelector('[role="dialog"]')) {
      if (lastMessageRowEl && lastMessageRowEl.isConnected) {
        captureSnapshot(lastMessageRowEl, 'enter-confirm');
      }
    }
    // Alt+B: режим приватности (блюр)
    if (e.altKey && (e.key === 'b' || e.key === 'B' || e.key === 'и' || e.key === 'И')) {
      e.preventDefault();
      state.privacyBlur = !state.privacyBlur;
      localStorage.setItem('mymax_privacy_blur', state.privacyBlur ? '1' : '0');
      applyStyles();
      showToast(state.privacyBlur ? 'Режим приватности включён (Alt+B)' : 'Режим приватности выключен');
    }
    // Alt+S: добавить последнее выделенное сообщение (ПКМ) в закладки мода
    if (e.altKey && (e.key === 's' || e.key === 'S' || e.key === 'ы' || e.key === 'Ы')) {
      e.preventDefault();
      if (lastMessageRowEl && lastMessageRowEl.isConnected) {
        const meta = extractMessageMeta(lastMessageRowEl);
        addBookmark({ chat: getActiveChatTitle(), time: meta.time, text: meta.text });
        showToast('Добавлено в закладки');
      } else {
        showToast('Сначала выберите сообщение (ПКМ)');
      }
    }
  }, true);

  // Двойной клик по тексту сообщения для быстрого копирования
  document.addEventListener('dblclick', (e) => {
    if (!state.dblClickCopy || isModElement(e.target)) return;
    const el = asElement(e.target);
    if (el?.closest('.mymax-mention, .mymax-verified-badge, .mymax-username-pill')) return;
    const bubbleText = el?.closest('main .bubbleContent .text, main [data-message-markup]');
    if (!bubbleText) return;
    const text = (bubbleText.innerText || '').trim();
    if (!text) return;
    navigator.clipboard?.writeText(text).then(() => {
      showToast('Текст скопирован');
    }).catch(() => {});
  }, true);

  function addToArchive(entry) {
    state.archive.unshift({
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      at: new Date().toLocaleTimeString().slice(0, 8),
      chat: entry.chat || 'Чат MAX',
      time: entry.time || '',
      kind: entry.kind || 'self',
      text: entry.text || '(без текста)'
    });
    if (state.archive.length > MAX_ARCHIVE_ITEMS) state.archive.length = MAX_ARCHIVE_ITEMS;
    saveJSON(ARCHIVE_KEY, state.archive);
    if (state.settingsOpen && state.activeTab === 'archive') renderSettingsContent();
  }

  function addBookmark(entry) {
    state.bookmarks.unshift({
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      at: new Date().toLocaleTimeString().slice(0, 8),
      chat: entry.chat || 'Чат MAX',
      time: entry.time || '',
      text: entry.text || '(без текста)'
    });
    if (state.bookmarks.length > MAX_ARCHIVE_ITEMS) state.bookmarks.length = MAX_ARCHIVE_ITEMS;
    saveJSON(BOOKMARKS_KEY, state.bookmarks);
    if (state.settingsOpen && state.activeTab === 'archive') renderSettingsContent();
  }

  function insertCloneInPlace(snap, nodeToInsert) {
    const parent = snap.parentEl && snap.parentEl.isConnected
      ? snap.parentEl
      : document.querySelector('main .history .scrollListContent, main .scrollListContent');

    if (!parent) return false;

    if (snap.nextSibling && snap.nextSibling.parentElement === parent) {
      parent.insertBefore(nodeToInsert, snap.nextSibling);
    } else if (snap.prevSibling && snap.prevSibling.parentElement === parent) {
      parent.insertBefore(nodeToInsert, snap.prevSibling.nextSibling);
    } else {
      const spacer = parent.querySelector(':scope > .spacer');
      if (spacer) parent.insertBefore(nodeToInsert, spacer);
      else parent.appendChild(nodeToInsert);
    }
    return true;
  }

  function savePersistedDeleted(entry) {
    // Сервер шлёт и op=128(REMOVED), и op=142 — одно и то же сообщение раньше сохранялось дважды
    if (entry.mid) {
      const chatKey = entry.chatId || getCurrentChatId();
      const dup = state.persistedDeleted.find((it) => it.mid === String(entry.mid) && it.chatId === chatKey);
      if (dup) return dup.id;
    }
    const id = entry.id || `del_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    state.persistedDeleted.push({
      id,
      mid: entry.mid ? String(entry.mid) : '',
      ts: Number(entry.ts) || 0,
      chatId: entry.chatId || getCurrentChatId(),
      chatTitle: entry.chatTitle || 'Чат MAX',
      text: entry.text || '(сообщение)',
      time: entry.time || '',
      isOut: Boolean(entry.isOut),
      senderName: entry.senderName || '',
      prevAnchor: entry.prevAnchor || '',
      nextAnchor: entry.nextAnchor || '',
      kind: entry.kind || 'self',
      savedAt: Date.now()
    });
    if (state.persistedDeleted.length > MAX_PERSISTED_DELETED) {
      state.persistedDeleted = state.persistedDeleted.slice(-MAX_PERSISTED_DELETED);
    }
    saveJSON(PERSISTED_DELETED_KEY, state.persistedDeleted);
    return id;
  }

  function removePersistedDeleted(id) {
    state.persistedDeleted = state.persistedDeleted.filter((item) => item.id !== id);
    saveJSON(PERSISTED_DELETED_KEY, state.persistedDeleted);
    document.querySelectorAll(`[data-mymax-restored-id="${CSS.escape(id)}"]`).forEach((el) => el.remove());
    if (state.settingsOpen && state.activeTab === 'archive') renderSettingsContent();
  }

  function buildRestoredMessageRow(item) {
    const row = document.createElement('div');
    row.className = 'item mymax-deleted-msg mymax-restored-msg';
    row.dataset.mymaxDeleted = '1';
    row.dataset.mymaxRestoredId = item.id;

    const isOut = Boolean(item.isOut);
    const kindHint = item.kind === 'blocked' ? 'Удалено собеседником' : 'Удалено';

    row.innerHTML = `
      <div role="listitem" class="block" style="padding: 2px 10px;">
        <div role="presentation" class="mymax-restored-wrap ${isOut ? 'mymax-restored-wrap--out' : 'mymax-restored-wrap--in'}">
          <div class="mymax-restored-bubble ${isOut ? 'mymax-restored-bubble--out' : 'mymax-restored-bubble--in'}"
               ${state.tgTheme ? `data-tg-role="${isOut ? 'bubble-out' : 'bubble-in'}"` : ''}>
            ${!isOut && item.senderName ? `<div class="mymax-restored-sender">${escapeHtml(item.senderName)}</div>` : ''}
            <div class="mymax-restored-text">${escapeHtml(item.text)}</div>
            <div class="mymax-restored-footer" title="${escapeHtml(kindHint)}">
              <span class="mymax-ayu-del">${AYU_TRASH_SVG}</span>
              ${item.time ? `<span class="mymax-restored-time">${escapeHtml(item.time)}</span>` : ''}
            </div>
          </div>
        </div>
      </div>
    `;
    return row;
  }

  function restorePersistedDeletedMessages() {
    if (state.settingsOpen) return;
    const chatId = getCurrentChatId();
    if (!chatId) return;

    const listContent = document.querySelector('main .history .scrollListContent');
    if (!listContent) return;

    const items = state.persistedDeleted.filter((m) => m.chatId === chatId);
    if (!items.length) return;

    const rows = Array.from(listContent.children).filter((el) => !el.classList.contains('spacer'));
    const findAnchorRow = (anchorText) => {
      if (!anchorText) return null;
      return rows.find((el) => {
        if (el.dataset?.mymaxDeleted === '1') return false;
        const txt = (el.innerText || '').replace(/\s+/g, ' ').trim();
        return txt.includes(anchorText);
      }) || null;
    };

    let tsIndex = null;
    const scrollableEl = document.querySelector('main .history .scrollListScrollable');
    const nearBottom = !scrollableEl || (scrollableEl.scrollHeight - scrollableEl.scrollTop - scrollableEl.clientHeight < 400);

    for (const item of items) {
      if (listContent.querySelector(`[data-mymax-restored-id="${CSS.escape(item.id)}"]`)) continue;

      // Если сообщение ещё есть в DOM (например, антиудаление удержало живую строку в памяти) — не дублируем, а просто помечаем её
      const targetNorm = String(item.text || '').replace(/\s+/g, ' ').trim();
      const targetNeedle = targetNorm.slice(0, 32);
      if (targetNeedle.length >= 2) {
        const liveMatch = rows.find((el) => {
          if (el.classList.contains('mymax-restored-msg') || el.classList.contains('mymax-cloned-msg')) return false;
          if (el.dataset?.mymaxRestoredId && el.dataset.mymaxRestoredId !== item.id) return false;
          const m = extractMessageMeta(el);
          const mNorm = String(m.fullText || m.text || '').replace(/\s+/g, ' ').trim();
          if (!mNorm) return false;
          const textMatches = mNorm === targetNorm || mNorm.includes(targetNeedle) || targetNorm.includes(mNorm.slice(0, 32));
          if (!textMatches) return false;
          if (item.time && m.time && !sameTime(item.time, m.time)) return false;
          return true;
        });
        if (liveMatch) {
          decorateAsDeleted(liveMatch, item.id);
          continue;
        }
      }

      const restoredEl = buildRestoredMessageRow(item);
      const nextEl = findAnchorRow(item.nextAnchor);
      const prevEl = !nextEl ? findAnchorRow(item.prevAnchor) : null;

      if (nextEl && nextEl.parentElement === listContent) {
        listContent.insertBefore(restoredEl, nextEl);
      } else if (prevEl && prevEl.parentElement === listContent) {
        listContent.insertBefore(restoredEl, prevEl.nextSibling);
      } else {
        let placed = false;
        if (item.ts) {
          // Якорей нет (чат был закрыт в момент удаления / перезапуск) — ставим по метке времени сообщения, а не в самый низ чата
          try {
            tsIndex = tsIndex || buildChatTsIndex(chatId);
            const plan = planByTimestamp(rows, item, tsIndex, nearBottom);
            if (plan.mode === 'skip') continue;
            if (plan.mode === 'before') { listContent.insertBefore(restoredEl, plan.ref); placed = true; }
            else if (plan.mode === 'after') { listContent.insertBefore(restoredEl, plan.ref.nextSibling); placed = true; }
          } catch {}
        }
        if (!placed) {
          const spacer = listContent.querySelector(':scope > .spacer');
          if (spacer) listContent.insertBefore(restoredEl, spacer);
          else listContent.appendChild(restoredEl);
        }
      }
    }
  }

  function buildChatTsIndex(chatId) {
    const byKey = new Map();
    for (const [k, rec] of liveMsgCache) {
      if (k.startsWith('msg:') || rec.chatId !== chatId || !rec.ts) continue;
      const nk = String(rec.text || '').replace(/\s+/g, ' ').trim().slice(0, 24);
      if (!nk) continue;
      let arr = byKey.get(nk);
      if (!arr) { arr = []; byKey.set(nk, arr); }
      arr.push(rec);
    }
    return byKey;
  }

  function getRowTs(rowEl, tsIndex) {
    const meta = extractMessageMeta(rowEl);
    const nk = String(meta.fullText || '').replace(/\s+/g, ' ').trim().slice(0, 24);
    if (!nk || nk === '(медиа / вложение)') return 0;
    const recs = tsIndex.get(nk);
    if (!recs || !recs.length) return 0;
    const exact = recs.find((r) => sameTime(r.time, meta.time));
    return exact ? exact.ts : 0;
  }

  // Определяет место удалённого сообщения среди видимых строк по времени. 'skip' — место за пределами загруженного окна истории:
  // сообщение появится само, когда пользователь долистает туда (так лента не «прыгает»).
  function planByTimestamp(rows, item, tsIndex, nearBottom) {
    let firstWithTs = null;
    let lastWithTs = null;
    for (const row of rows) {
      if (row.classList.contains('mymax-restored-msg') || row.classList.contains('mymax-cloned-msg') || row.classList.contains('spacer')) continue;
      const ts = getRowTs(row, tsIndex);
      if (!ts) continue;
      if (!firstWithTs) firstWithTs = row;
      if (ts > item.ts) {
        return row === firstWithTs ? { mode: 'skip' } : { mode: 'before', ref: row };
      }
      lastWithTs = row;
    }
    if (nearBottom) return lastWithTs ? { mode: 'after', ref: lastWithTs } : { mode: 'append' };
    return { mode: 'skip' };
  }

  function preserveMessageAfterDelete(snap) {
    if (!snap || !snap.clone) {
      showToast('Не удалось определить сообщение — откройте меню по тексту');
      return;
    }

    const recordId = savePersistedDeleted({
      chatId: snap.chatId || getCurrentChatId(),
      chatTitle: snap.chatTitle,
      text: snap.fullText || snap.previewText,
      time: snap.timeText,
      isOut: snap.isOut,
      senderName: snap.senderName,
      prevAnchor: snap.prevAnchor,
      nextAnchor: snap.nextAnchor,
      kind: 'self'
    });

    snap.clone.dataset.mymaxRestoredId = recordId;
    if (snap.rowEl) snap.rowEl.dataset.mymaxRestoredId = recordId;

    addToArchive({
      chat: snap.chatTitle,
      time: snap.timeText,
      kind: 'self',
      text: snap.previewText
    });

    const scrollable = document.querySelector('main .history .scrollListScrollable');
    const wasNearBottom = Boolean(scrollable && (scrollable.scrollHeight - scrollable.scrollTop - scrollable.clientHeight < 140));
    const keepVisibleAtScroll = () => {
      if (!scrollable || !wasNearBottom) return;
      requestAnimationFrame(() => {
        scrollable.scrollTop = scrollable.scrollHeight;
      });
    };

    const origMatch = (snap.fullText || snap.previewText || '').replace(/\s+/g, ' ').trim().slice(0, 24);
    let inserted = false;
    const ensureInserted = () => {
      if (inserted || snap.clone.isConnected) return;
      inserted = insertCloneInPlace(snap, snap.clone);
      if (inserted) keepVisibleAtScroll();
    };

    if (!snap.rowEl || !snap.rowEl.isConnected) {
      ensureInserted();
      return;
    }

    const observeTarget = (snap.parentEl && snap.parentEl.isConnected)
      ? snap.parentEl
      : document.querySelector('main .history, main') || document.body;

    const observer = new MutationObserver(() => {
      if (!snap.rowEl.isConnected) {
        observer.disconnect();
        ensureInserted();
        return;
      }
      const currentText = (snap.rowEl.innerText || '').replace(/\s+/g, ' ').trim();
      if (!currentText || (/сообщение удалено/i.test(currentText) && !/сообщение удалено/i.test(snap.previewText))) {
        observer.disconnect();
        snap.rowEl.replaceWith(snap.clone);
        inserted = true;
        keepVisibleAtScroll();
        return;
      }
      // Если Svelte переиспользовал data-index и подставил в rowEl следующее сообщение
      if (origMatch.length >= 3 && !currentText.includes(origMatch)) {
        observer.disconnect();
        if (snap.rowEl.parentElement) {
          snap.rowEl.parentElement.insertBefore(snap.clone, snap.rowEl);
          inserted = true;
          keepVisibleAtScroll();
        } else {
          ensureInserted();
        }
      }
    });

    observer.observe(observeTarget, { childList: true, subtree: true, characterData: true });

    setTimeout(() => {
      observer.disconnect();
      if (!inserted && !snap.clone.isConnected) {
        if (!snap.rowEl.isConnected) {
          ensureInserted();
        } else {
          const currentText = (snap.rowEl.innerText || '').replace(/\s+/g, ' ').trim();
          if (origMatch.length >= 3 && currentText && !currentText.includes(origMatch)) {
            if (snap.rowEl.parentElement) {
              snap.rowEl.parentElement.insertBefore(snap.clone, snap.rowEl);
              keepVisibleAtScroll();
            } else {
              ensureInserted();
            }
          } else {
            decorateAsDeleted(snap.rowEl, recordId);
            keepVisibleAtScroll();
          }
        }
      }
    }, 4000);
  }

  function showToast(text) {
    if (!document.body) return;
    let toast = document.getElementById('mymax-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'mymax-toast';
      document.body.appendChild(toast);
    }
    toast.textContent = text;
    toast.classList.add('show');
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => toast.classList.remove('show'), 3000);
  }

  function showDeleteChoiceModal(wsInstance, origSendFn, rawData, snap) {
    if (!document.body) {
      origSendFn.call(wsInstance, rawData);
      return;
    }
    const oldModal = document.getElementById('mymax-del-modal-bg');
    if (oldModal) oldModal.remove();

    const preview = snap?.previewText ? escapeHtml(snap.previewText) : 'Сообщение не распознано';

    const bg = document.createElement('div');
    bg.id = 'mymax-del-modal-bg';
    bg.innerHTML = `
      <div class="mymax-modal">
        <div class="mymax-modal-title">Удаление сообщения</div>
        <div class="mymax-modal-preview">${preview}</div>
        <div class="mymax-modal-desc">Как поступить с этим сообщением?</div>
        <button class="mymax-mbtn primary" id="mymax-del-keep">
          <span>Удалить у всех, оставить у себя</span>
          <small>Удалится на сервере, в чате останется локальная копия</small>
        </button>
        <button class="mymax-mbtn danger" id="mymax-del-full">
          <span>Удалить полностью</span>
        </button>
        <button class="mymax-mbtn ghost" id="mymax-del-cancel">Отмена</button>
      </div>
    `;
    document.body.appendChild(bg);

    const closeModal = () => {
      document.removeEventListener('keydown', onKeyDown, true);
      bg.remove();
    };

    const cancelAction = () => {
      if (snap && snap.rowEl && !snap.rowEl.isConnected && snap.rawClone) {
        insertCloneInPlace(snap, snap.rawClone);
      }
      showToast('Удаление отменено');
      closeModal();
    };

    const onKeyDown = (ev) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        cancelAction();
      }
    };
    document.addEventListener('keydown', onKeyDown, true);

    bg.onclick = (ev) => { if (ev.target === bg) cancelAction(); };

    bg.querySelector('#mymax-del-keep').onclick = () => {
      if (wsInstance.readyState !== WebSocket.OPEN) {
        showToast('Соединение потеряно, обновите страницу');
        closeModal();
        return;
      }
      lastSelfDeleteAt = Date.now();
      preserveMessageAfterDelete(snap);
      origSendFn.call(wsInstance, rawData);
      showToast('Удалено на сервере — копия сохранена в чате');
      closeModal();
    };

    bg.querySelector('#mymax-del-full').onclick = () => {
      if (wsInstance.readyState === WebSocket.OPEN) {
        lastSelfDeleteAt = Date.now();
        origSendFn.call(wsInstance, rawData);
      }
      closeModal();
    };

    bg.querySelector('#mymax-del-cancel').onclick = cancelAction;
  }

  // ==================== WEBSOCKET ПЕРЕХВАТ ====================

  function toBuffer(data) {
    if (data instanceof ArrayBuffer) return data;
    if (ArrayBuffer.isView(data)) {
      return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
    }
    return null;
  }

  function cloneRawData(data) {
    if (typeof data === 'string') return data;
    const buf = toBuffer(data);
    return buf ? buf.slice(0) : data;
  }

  function parsePacket(data) {
    if (typeof data === 'string') {
      try {
        const obj = JSON.parse(data);
        if (obj && typeof obj === 'object' && 'opcode' in obj) {
          return {
            cmd: Number(obj.cmd ?? 0),
            seq: Number(obj.seq ?? 0),
            opcode: Number(obj.opcode),
            size: data.length,
            text: data.slice(0, 500),
            json: obj,
            payload: obj.payload ?? null
          };
        }
      } catch {
        return null;
      }
      return null;
    }

    const buf = toBuffer(data);
    if (!buf || buf.byteLength < 10) return null;

    const view = new DataView(buf);
    const cmd = view.getUint8(1);
    const seq = view.getInt16(2, false);
    const opcode = view.getInt16(4, false);
    const lz4Factor = view.getUint8(6);
    const payloadLen = (view.getUint8(7) << 16) | (view.getUint8(8) << 8) | view.getUint8(9);

    let payloadBytes = null;
    let payloadObj = null;
    if (payloadLen > 0 && buf.byteLength >= 10 + payloadLen) {
      const rawSlice = new Uint8Array(buf, 10, payloadLen);
      if (lz4Factor > 0) {
        const maxOut = Math.min(Math.max(payloadLen * lz4Factor + 256, 1024), 2 * 1024 * 1024);
        payloadBytes = lz4Decompress(rawSlice, maxOut);
      } else {
        payloadBytes = rawSlice;
      }
      if (payloadBytes && payloadBytes.length > 0) {
        payloadObj = decodeMsgPack(payloadBytes);
      }
    }

    let cleanText = '';
    if (payloadObj && typeof payloadObj === 'object') {
      try {
        cleanText = JSON.stringify(payloadObj).slice(0, 600);
      } catch {
        cleanText = '';
      }
    }
    if (!cleanText) {
      const src = payloadBytes || new Uint8Array(buf, 10, Math.min(buf.byteLength - 10, 2048));
      const rawText = new TextDecoder('utf-8', { fatal: false }).decode(src.subarray(0, Math.min(src.length, 2048)));
      cleanText = rawText.replace(/[^\x20-\x7EА-Яа-яЁё]/g, ' ').replace(/\s+/g, ' ').trim();
    }

    return { cmd, seq, opcode, size: buf.byteLength, text: cleanText, json: payloadObj, payload: payloadObj };
  }

  function lz4Decompress(src, maxOutSize) {
    try {
      const out = new Uint8Array(maxOutSize);
      const r = src.length;
      let i = 0;
      let a = 0;
      while (i < r) {
        const token = src[i++];
        let litLen = token >>> 4;
        if (litLen === 15) {
          let extra;
          do {
            if (i >= r) return null;
            extra = src[i++];
            litLen += extra;
          } while (extra === 255);
        }
        if (i + litLen > r || a + litLen > maxOutSize) return null;
        out.set(src.subarray(i, i + litLen), a);
        i += litLen;
        a += litLen;
        if (i >= r) break;
        if (i + 2 > r) return null;
        const offset = src[i++] | (src[i++] << 8);
        if (offset === 0 || offset > a) return null;
        let matchLen = (token & 15) + 4;
        if ((token & 15) === 15) {
          let extra;
          do {
            if (i >= r) return null;
            extra = src[i++];
            matchLen += extra;
          } while (extra === 255);
        }
        if (a + matchLen > maxOutSize) return null;
        const matchStart = a - offset;
        if (offset >= matchLen) {
          out.set(out.subarray(matchStart, matchStart + matchLen), a);
          a += matchLen;
        } else {
          const end = a + matchLen;
          let ptr = matchStart;
          while (a < end) out[a++] = out[ptr++];
        }
      }
      return out.subarray(0, a);
    } catch {
      return null;
    }
  }

  const mpUtf8 = new TextDecoder('utf-8', { fatal: false });
  function decodeMsgPack(bytes) {
    try {
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      let pos = 0;
      const len = bytes.length;

      const readStr = (n) => {
        if (pos + n > len) throw new Error('eof');
        const s = mpUtf8.decode(bytes.subarray(pos, pos + n));
        pos += n;
        return s;
      };
      const readU24 = () => {
        if (pos + 3 > len) throw new Error('eof');
        const v = (bytes[pos] << 16) | (bytes[pos + 1] << 8) | bytes[pos + 2];
        pos += 3;
        return v;
      };
      const readBig = (signed) => {
        if (pos + 8 > len) throw new Error('eof');
        const bi = signed ? view.getBigInt64(pos, false) : view.getBigUint64(pos, false);
        pos += 8;
        if (bi <= BigInt(Number.MAX_SAFE_INTEGER) && bi >= BigInt(Number.MIN_SAFE_INTEGER)) {
          return Number(bi);
        }
        return bi.toString();
      };
      const readExt = (n) => {
        if (pos + 1 + n > len) throw new Error('eof');
        const extType = view.getInt8(pos);
        const dataSlice = bytes.subarray(pos + 1, pos + 1 + n);
        pos += 1 + n;
        if (extType === 1) return decodeMsgPack(dataSlice);
        return null;
      };

      const read = () => {
        if (pos >= len) throw new Error('eof');
        const b = bytes[pos++];
        if (b <= 0x7f) return b;
        if (b >= 0xe0) return b - 256;
        if ((b & 0xf0) === 0x80) return readMap(b & 0x0f);
        if ((b & 0xf0) === 0x90) return readArr(b & 0x0f);
        if ((b & 0xe0) === 0xa0) return readStr(b & 0x1f);

        switch (b) {
          case 0xc0: return null;
          case 0xc2: return false;
          case 0xc3: return true;
          case 0xc4: { const n = view.getUint8(pos); pos += 1 + n; return `[bin:${n}]`; }
          case 0xc5: { const n = view.getUint16(pos, false); pos += 2 + n; return `[bin:${n}]`; }
          case 0xc6: { const n = view.getUint32(pos, false); pos += 4 + n; return `[bin:${n}]`; }
          case 0xc7: { const n = view.getUint8(pos); pos += 1; return readExt(n); }
          case 0xc8: { const n = view.getUint16(pos, false); pos += 2; return readExt(n); }
          case 0xc9: { const n = view.getUint32(pos, false); pos += 4; return readExt(n); }
          case 0xca: { const v = view.getFloat32(pos, false); pos += 4; return v; }
          case 0xcb: { const v = view.getFloat64(pos, false); pos += 8; return v; }
          case 0xcc: { const v = view.getUint8(pos); pos += 1; return v; }
          case 0xcd: { const v = view.getUint16(pos, false); pos += 2; return v; }
          case 0xce: { const v = view.getUint32(pos, false); pos += 4; return v; }
          case 0xcf: return readBig(false);
          case 0xd0: { const v = view.getInt8(pos); pos += 1; return v; }
          case 0xd1: { const v = view.getInt16(pos, false); pos += 2; return v; }
          case 0xd2: { const v = view.getInt32(pos, false); pos += 4; return v; }
          case 0xd3: return readBig(true);
          case 0xd4: return readExt(1);
          case 0xd5: return readExt(2);
          case 0xd6: return readExt(4);
          case 0xd7: return readExt(8);
          case 0xd8: return readExt(16);
          case 0xd9: { const n = view.getUint8(pos); pos += 1; return readStr(n); }
          case 0xda: { const n = view.getUint16(pos, false); pos += 2; return readStr(n); }
          case 0xdb: { const n = view.getUint32(pos, false); pos += 4; return readStr(n); }
          case 0xdc: { const n = view.getUint16(pos, false); pos += 2; return readArr(n); }
          case 0xdd: { const n = view.getUint32(pos, false); pos += 4; return readArr(n); }
          case 0xde: { const n = view.getUint16(pos, false); pos += 2; return readMap(n); }
          case 0xdf: { const n = view.getUint32(pos, false); pos += 4; return readMap(n); }
          default: throw new Error(`mp:${b}`);
        }
      };

      const readArr = (n) => {
        if (n > 5000) throw new Error('arr-limit');
        const arr = new Array(n);
        for (let i = 0; i < n; i++) arr[i] = read();
        return arr;
      };

      const readMap = (n) => {
        if (n > 2000) throw new Error('map-limit');
        const obj = {};
        for (let i = 0; i < n; i++) {
          const k = read();
          obj[String(k)] = read();
        }
        return obj;
      };

      void readU24;
      return read();
    } catch {
      return null;
    }
  }

  const liveMsgCache = new Map(); // `${chatId}:${msgId}` или `msg:${msgId}` -> record
  // Кеш переживает перезапуск: раньше сообщение, удалённое собеседником после перезахода, терялось безвозвратно (кеш жил только в памяти)
  try {
    const savedLive = loadJSON(LIVE_CACHE_KEY, []);
    if (Array.isArray(savedLive)) {
      savedLive.forEach((rec) => {
        if (!rec || !rec.id || !rec.text) return;
        if (rec.chatId) liveMsgCache.set(`${rec.chatId}:${rec.id}`, rec);
        liveMsgCache.set(`msg:${rec.id}`, rec);
      });
    }
  } catch {}
  let liveCacheSaveTimer = null;
  function scheduleLiveCacheSave() {
    if (liveCacheSaveTimer || !state.antiDelete) return;
    liveCacheSaveTimer = setTimeout(() => {
      liveCacheSaveTimer = null;
      try {
        const out = [];
        for (const [k, rec] of liveMsgCache) {
          if (!k.startsWith('msg:')) out.push(rec);
        }
        saveJSON(LIVE_CACHE_KEY, out.slice(-MAX_LIVE_CACHE));
      } catch {}
    }, 2500);
  }
  const chatTitleCache = new Map(); // chatId -> title
  let selfUserId = '';

  function normalizeTs(ts) {
    const num = Number(ts);
    if (!Number.isFinite(num) || num <= 0) return 0;
    return num > 1e12 ? num : num * 1000;
  }

  function formatMsgTime(ts) {
    const ms = ts ? normalizeTs(ts) : Date.now();
    if (!ms) return '';
    const d = new Date(ms);
    if (Number.isNaN(d.getTime())) return '';
    // Фиксированный ru-RU 24ч: раньше зависело от локали телефона и время не совпадало с тем, что рисует MAX
    return d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', hour12: false });
  }

  function sameTime(a, b) {
    const n = (t) => String(t || '').trim().replace('.', ':').replace(/^0+(?=\d)/, '');
    return Boolean(a) && Boolean(b) && n(a) === n(b);
  }

  const ATTACH_LABELS = {
    PHOTO: 'Фото', IMAGE: 'Фото', VIDEO: 'Видео', VIDEO_NOTE: 'Видеосообщение', AUDIO: 'Аудио', VOICE: 'Голосовое сообщение',
    FILE: 'Файл', STICKER: 'Стикер', CONTACT: 'Контакт', SHARE: 'Ссылка', LOCATION: 'Геопозиция', CALL: 'Звонок', ANIMATION: 'GIF'
  };

  function extractMsgObjText(msg) {
    if (!msg || typeof msg !== 'object') return '';
    const txt = (msg.text || '').trim();
    if (txt) return txt;
    if (Array.isArray(msg.attaches) && msg.attaches.length) {
      const first = msg.attaches[0];
      if (first?.title) return `[Вложение: ${first.title}]`;
      const type = String(first?._type || first?.type || '').toUpperCase();
      if (type && ATTACH_LABELS[type]) return `[${ATTACH_LABELS[type]}]`;
      if (type) return `[${type}]`;
      return '[Вложение]';
    }
    return '';
  }

  function cacheProtocolMessage(chatId, msg, chatTitle = '') {
    if (!msg || msg.id === undefined || msg.id === null) return;
    if (msg.status === 'REMOVED' || msg.status === 'DELETED') return;
    const text = extractMsgObjText(msg);
    if (!text) return;
    const cid = chatId !== undefined && chatId !== null ? String(chatId) : '';
    const mid = String(msg.id);
    const rec = {
      id: mid,
      chatId: cid,
      chatTitle: chatTitle || (cid ? chatTitleCache.get(cid) : '') || 'Чат MAX',
      text: text.slice(0, 1000),
      time: formatMsgTime(msg.time),
      ts: normalizeTs(msg.time),
      senderId: msg.sender !== undefined && msg.sender !== null ? String(msg.sender) : ''
    };
    if (cid) liveMsgCache.set(`${cid}:${mid}`, rec);
    liveMsgCache.set(`msg:${mid}`, rec);
    while (liveMsgCache.size > MAX_LIVE_CACHE * 2) {
      const firstKey = liveMsgCache.keys().next().value;
      if (!firstKey) break;
      liveMsgCache.delete(firstKey);
    }
    scheduleLiveCacheSave();
  }

  function discoverBuiltinFromContact(contact, isOwnProfile = false) {
    if (!contact || typeof contact !== 'object') return false;
    const phone = normalizePhone(contact.phone);
    const preset = phone ? BUILTIN_PHONE_COSMETICS[phone] : null;
    if (!preset) return false;

    let changed = false;
    const id = contact.id !== undefined && contact.id !== null ? String(contact.id) : '';
    if (isOwnProfile || (selfUserId && id && id === selfUserId)) {
      if (state.builtinDiscovered.selfPhone !== phone) {
        state.builtinDiscovered.selfPhone = phone;
        changed = true;
      }
      return changed;
    }

    // Привязываем ТОЛЬКО к самому контакту (никогда к selfUserId, каналам или группам)
    if (id && !state.builtinDiscovered.byId[id]) {
      state.builtinDiscovered.byId[id] = { ...preset, phone };
      changed = true;
    }

    const nameCandidates = [];
    if (Array.isArray(contact.names)) {
      contact.names.forEach((n) => {
        if (!n) return;
        const full = [n.firstName, n.lastName].filter(Boolean).join(' ').trim();
        if (full) nameCandidates.push(full);
        if (n.name) nameCandidates.push(String(n.name).trim());
        if (n.firstName) nameCandidates.push(String(n.firstName).trim());
      });
    }
    if (contact.name) nameCandidates.push(String(contact.name).trim());

    nameCandidates.forEach((nm) => {
      const k = normalizeKey(nm);
      if (k && !state.builtinDiscovered.byName[k]) {
        state.builtinDiscovered.byName[k] = { ...preset, phone };
        changed = true;
      }
    });
    return changed;
  }

  const contactMetaCache = new Map(); // id or normalized name -> { username, bio, avatarUrl, phone }
  const dialogToPeerId = new Map(); // dialogId -> peerUserId
  const titleToPeers = new Map(); // normalizedTitle -> Set(peerUserId): помогает отличить однофамильцев и не раздавать чужие значки по имени
  const contactNameById = new Map(); // userId -> имя (для подписи отправителя в восстановленных удалённых сообщениях групп)

  // changedKeys/removedKeys — «дельта»: так два аккаунта (две WebView) не затирают записи друг друга.
  // Без аргументов отправляется весь пул (админка).
  function saveSharedProfilesToBridge(changedKeys, removedKeys) {
    saveJSON(SHARED_PROFILES_KEY, state.sharedProfiles);
    try {
      const bridge = window.MyMAXAndroidBridge;
      if (bridge?.mergeSharedProfilesJson) {
        const delta = {};
        if (Array.isArray(changedKeys) || Array.isArray(removedKeys)) {
          (changedKeys || []).forEach((k) => { if (state.sharedProfiles[k]) delta[k] = state.sharedProfiles[k]; });
          (removedKeys || []).forEach((k) => { delta[k] = null; });
        } else {
          Object.assign(delta, state.sharedProfiles);
        }
        bridge.mergeSharedProfilesJson(JSON.stringify(delta));
      } else if (bridge?.saveSharedProfilesJson) {
        bridge.saveSharedProfilesJson(JSON.stringify(state.sharedProfiles || {}));
      }
    } catch {}
  }

  let sharedPoolMigrated = false;
  function refreshSharedProfilesFromBridge() {
    try {
      const bridge = window.MyMAXAndroidBridge;
      if (!bridge?.getSharedProfilesJson) return;
      const parsed = JSON.parse(bridge.getSharedProfilesJson() || '{}');
      if (!parsed || typeof parsed !== 'object') return;
      if (bridge.mergeSharedProfilesJson) {
        // Источник истины — общее хранилище. Один раз заливаем в него локальный пул (миграция со старой версии).
        if (!Object.keys(parsed).length && Object.keys(state.sharedProfiles).length && !sharedPoolMigrated) {
          sharedPoolMigrated = true;
          saveSharedProfilesToBridge();
          return;
        }
        state.sharedProfiles = parsed;
      } else {
        state.sharedProfiles = { ...state.sharedProfiles, ...parsed };
      }
    } catch {}
  }

  function publishOwnProfileToShared(entry) {
    if (!entry || typeof entry !== 'object') return;
    refreshSharedProfilesFromBridge();
    const ownPhone = normalizePhone(entry.phone || state.builtinDiscovered?.selfPhone || '');
    const uid = entry.userId || selfUserId || '';
    const clean = {
      target: entry.target || state.myProfile.name || detectOwnMaxName() || '',
      username: (entry.username !== undefined ? entry.username : state.myProfile.username || '').replace(/^@+/, ''),
      bio: entry.bio !== undefined ? entry.bio : (state.myProfile.bio || ''),
      phone: ownPhone,
      userId: uid,
      badge: entry.badge || '',
      title: entry.title || '',
      colorMode: entry.colorMode || '',
      color1: entry.color1 || '',
      color2: entry.color2 || '',
      bannerPreset: entry.bannerPreset || 'none',
      bannerUrl: entry.bannerUrl || '',
      bannerDataUrl: entry.bannerDataUrl || '',
      bannerMediaKey: entry.bannerMediaKey || '',
      bannerMediaType: entry.bannerMediaType || ''
    };
    const keys = [];
    if (ownPhone) keys.push(`phone:${ownPhone}`);
    if (uid) keys.push(`id:${uid}`);
    if (clean.username) keys.push(`@${normalizeKey(clean.username)}`);
    if (!ownPhone && !uid) {
      const nKey = normalizeKey(clean.target);
      if (nKey) keys.push(nKey);
    }
    if (!keys.length) return;

    // Старые @юзернеймы этого же человека удаляем, иначе после смены ника старый продолжает работать и «занят»
    const keySet = new Set(keys);
    const removed = [];
    Object.keys(state.sharedProfiles).forEach((k) => {
      if (keySet.has(k) || !k.startsWith('@')) return;
      const e = state.sharedProfiles[k];
      if (!e) return;
      const samePhone = ownPhone && normalizePhone(e.phone) === ownPhone;
      const sameUid = uid && String(e.userId || '') === String(uid);
      if (samePhone || sameUid) {
        delete state.sharedProfiles[k];
        removed.push(k);
      }
    });

    const prevUrls = new Set();
    keys.forEach((k) => {
      const u = state.sharedProfiles[k]?.bannerUrl;
      if (u) prevUrls.add(u);
    });

    keys.forEach((k) => {
      state.sharedProfiles[k] = { ...(state.sharedProfiles[k] || {}), ...clean };
    });
    saveSharedProfilesToBridge(keys, removed);

    // Баннер сброшен/заменён на другой источник — убираем осиротевший файл из общего хранилища
    const newSeg = sharedMediaSeg(clean.bannerUrl);
    prevUrls.forEach((u) => {
      const oldSeg = sharedMediaSeg(u);
      if (oldSeg && oldSeg !== newSeg) dropSharedMediaByUrl(u);
    });
  }

  function cacheOwnAvatarFromContact(contact) {
    if (!contact || typeof contact !== 'object') return;
    const rawUrl = contact.baseUrl || contact.baseRawUrl || contact.avatarUrl || contact.photoUrl || (contact.photo && (contact.photo.baseUrl || contact.photo.url)) || '';
    if (typeof rawUrl === 'string' && /^https?:\/\//i.test(rawUrl)) {
      try { localStorage.setItem('mymax_own_avatar_url', rawUrl); } catch {}
    }
    if (Array.isArray(contact.names) && contact.names[0]) {
      const n = contact.names[0];
      const full = [n.firstName, n.lastName].filter(Boolean).join(' ').trim() || String(n.name || '').trim();
      if (full) {
        try { localStorage.setItem('mymax_own_name_cache', full); } catch {}
      }
    }
  }

  function cacheContactMeta(contact) {
    if (!contact || typeof contact !== 'object') return;
    if (contact.id !== undefined && contact.id !== null && Array.isArray(contact.names) && contact.names[0]) {
      const n0 = contact.names[0];
      const fullName = [n0?.firstName, n0?.lastName].filter(Boolean).join(' ').trim() || String(n0?.name || '').trim();
      if (fullName) contactNameById.set(String(contact.id), fullName.slice(0, 60));
    }
    const rawUrl = contact.baseUrl || contact.baseRawUrl || contact.avatarUrl || contact.photoUrl || '';
    const phone = normalizePhone(contact.phone);
    const bio = typeof contact.description === 'string' ? contact.description.trim() : '';
    let uname = typeof contact.username === 'string' ? contact.username.trim().replace(/^@+/, '') : '';
    if (!uname && typeof contact.link === 'string') {
      const m = contact.link.match(/max\.ru\/([A-Za-z0-9_.-]{3,})/i);
      if (m && !/^id\d+$/i.test(m[1]) && !/^join/i.test(m[1])) uname = m[1];
    }
    if (!bio && !uname && !rawUrl && !phone) return;
    const meta = { username: uname, bio, avatarUrl: rawUrl, phone };
    if (contact.id !== undefined && contact.id !== null) {
      contactMetaCache.set(String(contact.id), { ...contactMetaCache.get(String(contact.id)), ...meta });
    }
    if (Array.isArray(contact.names)) {
      contact.names.forEach((n) => {
        const full = [n?.firstName, n?.lastName].filter(Boolean).join(' ').trim() || String(n?.name || '').trim();
        if (full) contactMetaCache.set(`name:${normalizeKey(full)}`, { ...contactMetaCache.get(`name:${normalizeKey(full)}`), ...meta });
      });
    }
  }

  function observeProtocolMessages(pkt) {
    if (!pkt || !pkt.payload || typeof pkt.payload !== 'object') return;
    const p = pkt.payload;
    let builtinChanged = false;

    if (pkt.cmd === 1 && p.profile?.contact) {
      if (p.profile.contact.id !== undefined) selfUserId = String(p.profile.contact.id);
      cacheOwnAvatarFromContact(p.profile.contact);
      if (discoverBuiltinFromContact(p.profile.contact, true)) builtinChanged = true;
      syncOwnProfileToShared();
      setTimeout(initUI, 60);
    }
    if (p.contact) {
      cacheContactMeta(p.contact);
      if (selfUserId && p.contact.id !== undefined && String(p.contact.id) === selfUserId) cacheOwnAvatarFromContact(p.contact);
      if (discoverBuiltinFromContact(p.contact, false)) builtinChanged = true;
    }
    if (Array.isArray(p.contacts)) {
      p.contacts.forEach((c) => {
        cacheContactMeta(c);
        if (selfUserId && c?.id !== undefined && String(c.id) === selfUserId) cacheOwnAvatarFromContact(c);
        if (discoverBuiltinFromContact(c, false)) builtinChanged = true;
      });
    }

    const mapDialogPeer = (c) => {
      if (!c || c.id === undefined) return;
      const cid = String(c.id);
      const title = c.title || c.baseTitle || '';
      if (title) chatTitleCache.set(cid, String(title).slice(0, 50));
      // Строго только 1-на-1 диалог (DIALOG) и строго другой участник (pid !== selfUserId), никогда каналы/группы!
      if (c.type === 'DIALOG' && c.participants && typeof c.participants === 'object') {
        const peerIds = Object.keys(c.participants).filter((id) => !selfUserId || id !== selfUserId);
        if (peerIds.length === 1) {
          const pid = String(peerIds[0]);
          dialogToPeerId.set(cid, pid);
          if (title) {
            const tk = normalizeKey(title);
            if (tk) {
              let set = titleToPeers.get(tk);
              if (!set) { set = new Set(); titleToPeers.set(tk, set); }
              set.add(pid);
            }
          }
          const peerMeta = contactMetaCache.get(pid);
          if (peerMeta) contactMetaCache.set(cid, { ...contactMetaCache.get(cid), ...peerMeta });
          const found = state.builtinDiscovered.byId[pid];
          if (found && !state.builtinDiscovered.byId[cid]) {
            state.builtinDiscovered.byId[cid] = found;
            if (title) state.builtinDiscovered.byName[normalizeKey(title)] = found;
            builtinChanged = true;
          }
        }
      }
    };

    if (p.chat) mapDialogPeer(p.chat);
    if (Array.isArray(p.chats)) {
      p.chats.forEach(mapDialogPeer);
    }

    const chatId = p.chatId ?? p.chat?.id;
    const chatTitle = (p.chat?.title || (chatId !== undefined ? chatTitleCache.get(String(chatId)) : '') || '');

    if (pkt.opcode === 128 && pkt.cmd === 0 && p.message) {
      cacheProtocolMessage(chatId, p.message, chatTitle);
      // В режиме «Не читать» считаем только реально НОВЫЕ входящие сообщения для локального бейджа
      if (state.ghostRead && p.message.status !== 'REMOVED' && p.message.status !== 'DELETED') {
        const cid = chatId !== undefined && chatId !== null ? String(chatId) : '';
        const sender = p.message.sender !== undefined && p.message.sender !== null ? String(p.message.sender) : '';
        const isSelf = Boolean(selfUserId && sender && sender === selfUserId);
        if (!isSelf && cid && cid !== getCurrentChatId()) {
          const tKey = chatTitle ? `title:${normalizeKey(chatTitle)}` : '';
          let ghostUpdated = false;
          if (state.ghostReadMap[cid]) {
            state.ghostReadMap[cid].extraUnread = (state.ghostReadMap[cid].extraUnread || 0) + 1;
            ghostUpdated = true;
          }
          if (tKey && state.ghostReadMap[tKey]) {
            state.ghostReadMap[tKey].extraUnread = (state.ghostReadMap[tKey].extraUnread || 0) + 1;
            ghostUpdated = true;
          }
          if (ghostUpdated) saveJSON(GHOST_READ_MAP_KEY, state.ghostReadMap);
        }
      }
    } else if (pkt.opcode === 49 && pkt.cmd === 1 && Array.isArray(p.messages)) {
      p.messages.forEach((m) => cacheProtocolMessage(chatId, m, chatTitle));
    } else if (pkt.opcode === 64 && pkt.cmd === 1 && p.message) {
      cacheProtocolMessage(chatId, p.message, chatTitle);
    } else if (pkt.opcode === 19 && pkt.cmd === 1 && Array.isArray(p.chats)) {
      p.chats.forEach((c) => {
        mapDialogPeer(c);
        if (c?.lastMessage) cacheProtocolMessage(c.id, c.lastMessage, c.title || '');
      });
    }

    if (builtinChanged) {
      saveJSON(BUILTIN_DISCOVERED_KEY, state.builtinDiscovered);
      setTimeout(() => { try { applyCosmetics(); } catch {} }, 50);
    }
  }

  function addLog(dir, pkt, blocked = false) {
    if (!pkt) return;
    const time = new Date().toLocaleTimeString().slice(0, 8);
    state.logs.unshift({
      time, dir, opcode: pkt.opcode, cmd: pkt.cmd, size: pkt.size,
      text: pkt.text.slice(0, 100) || `(${pkt.size}b)`, blocked
    });
    if (state.logs.length > 60) state.logs.pop();
    if (state.settingsOpen && state.activeTab === 'archive') renderLogsIntoModal();
  }

  function shouldBlockOut(pkt) {
    if (!pkt || pkt.cmd !== 0) return false;
    if (state.ghostRead && state.ghostOutOpcodes.includes(pkt.opcode)) return true;
    return false;
  }

  function extractIncomingDeletes(pkt) {
    if (!pkt || pkt.cmd !== 0) return null;
    const p = pkt.payload;
    if (pkt.opcode === 128 && p && typeof p === 'object' && p.message) {
      const st = String(p.message.status || '').toUpperCase();
      if (st === 'REMOVED' || st === 'DELETED') {
        const cid = p.chatId !== undefined ? String(p.chatId) : '';
        const mid = p.message.id !== undefined ? String(p.message.id) : '';
        return {
          chatId: cid,
          chatTitle: (p.chat?.title || (cid ? chatTitleCache.get(cid) : '') || '').slice(0, 50),
          messageIds: mid ? [mid] : [],
          inlineMessage: p.message
        };
      }
      return null;
    }
    if (pkt.opcode === 142 && p && typeof p === 'object' && Array.isArray(p.messageIds) && p.messageIds.length > 0) {
      const cid = p.chat?.id !== undefined ? String(p.chat.id) : '';
      return {
        chatId: cid,
        chatTitle: (p.chat?.title || (cid ? chatTitleCache.get(cid) : '') || '').slice(0, 50),
        messageIds: p.messageIds.map((x) => String(x)),
        inlineMessage: null
      };
    }
    return null;
  }

  function shouldBlockIn(pkt) {
    if (!pkt) return false;
    observeProtocolMessages(pkt);

    if (pkt.cmd !== 0 || pkt.opcode < 128) return false;

    const delInfo = state.antiDelete ? extractIncomingDeletes(pkt) : null;
    if (delInfo) {
      const isOwnEcho = Date.now() - lastSelfDeleteAt < 4000;
      if (!isOwnEcho) {
        const currentChatId = getCurrentChatId();
        const targetChatId = delInfo.chatId || currentChatId;
        const chatTitle = delInfo.chatTitle || (targetChatId === currentChatId ? getActiveChatTitle() : 'Чат MAX');
        const visibleRows = targetChatId && targetChatId === currentChatId
          ? Array.from(document.querySelectorAll('main .history [data-index]'))
          : [];

        const idsToProcess = delInfo.messageIds.length ? delInfo.messageIds : [''];
        let savedAny = false;

        for (const mid of idsToProcess) {
          const cached = (targetChatId && mid ? liveMsgCache.get(`${targetChatId}:${mid}`) : null) ||
            (mid ? liveMsgCache.get(`msg:${mid}`) : null);

          let matchedRow = null;
          if (cached?.text && !/^\d{1,2}[:.]\d{2}$/.test(cached.text.trim())) {
            const needle = cached.text.replace(/\s+/g, ' ').trim().slice(0, 28);
            if (needle.length >= 2) {
              const candidates = visibleRows.filter((r) => !r.dataset.mymaxRestoredId && (r.innerText || '').replace(/\s+/g, ' ').includes(needle));
              // Короткие тексты («ок», «да») встречаются в нескольких сообщениях — раньше помечалось первое попавшееся, т.е. часто НЕ то
              matchedRow = candidates.find((r) => sameTime(extractMessageMeta(r).time, cached.time)) ||
                (candidates.length === 1 ? candidates[0] : null);
            }
          }

          if (matchedRow) {
            const meta = extractMessageMeta(matchedRow);
            const rid = savePersistedDeleted({
              chatId: targetChatId || currentChatId,
              chatTitle,
              mid,
              ts: cached?.ts || 0,
              text: cached?.text || meta.fullText,
              time: cached?.time || meta.time,
              isOut: meta.isOut,
              senderName: meta.senderName,
              prevAnchor: extractRowAnchor(matchedRow.previousElementSibling),
              nextAnchor: extractRowAnchor(matchedRow.nextElementSibling),
              kind: 'blocked'
            });
            matchedRow.dataset.mymaxRestoredId = rid;
            decorateAsDeleted(matchedRow, rid);
            addToArchive({
              chat: chatTitle,
              time: cached?.time || meta.time || new Date().toLocaleTimeString().slice(0, 5),
              kind: 'blocked',
              text: (cached?.text || meta.previewText).slice(0, 140)
            });
            savedAny = true;
          } else if (cached) {
            savePersistedDeleted({
              chatId: targetChatId,
              chatTitle: cached.chatTitle || chatTitle,
              mid,
              ts: cached.ts || 0,
              text: cached.text,
              time: cached.time,
              isOut: Boolean(selfUserId && cached.senderId && cached.senderId === selfUserId),
              senderName: String(targetChatId).startsWith('-') ? (contactNameById.get(cached.senderId) || '') : '',
              prevAnchor: '',
              nextAnchor: '',
              kind: 'blocked'
            });
            addToArchive({
              chat: cached.chatTitle || chatTitle,
              time: cached.time || new Date().toLocaleTimeString().slice(0, 5),
              kind: 'blocked',
              text: cached.text.slice(0, 140)
            });
            savedAny = true;
          }
        }

        if (!savedAny) {
          addToArchive({
            chat: chatTitle,
            time: new Date().toLocaleTimeString().slice(0, 5),
            kind: 'blocked',
            text: `Удалено сообщение (op=${pkt.opcode}${delInfo.messageIds.length ? ', id=' + delInfo.messageIds[0] : ''})`
          });
        }
        showToast('Собеседник удалил сообщение — сохранено');
      }
      return true;
    }
    return false;
  }

  const origSend = WebSocket.prototype.send;
  WebSocket.prototype.send = function (data) {
    try {
      const pkt = parsePacket(data);
      if (pkt && pkt.opcode === 66 && pkt.cmd === 0 && state.askOnDelete) {
        const snap = resolveSnapshotForDelete();
        const clonedData = cloneRawData(data);
        addLog('OUT', pkt, false);
        showDeleteChoiceModal(this, origSend, clonedData, snap);
        return;
      }
      const blocked = shouldBlockOut(pkt);
      addLog('OUT', pkt, blocked);
      if (blocked) return;
    } catch (err) {
      console.error('[MyMAX OUT err]', err);
    }
    return origSend.apply(this, arguments);
  };

  function handleIncoming(e) {
    try {
      const pkt = parsePacket(e.data);
      const blocked = shouldBlockIn(pkt);
      addLog('IN', pkt, blocked);
      return blocked;
    } catch (err) {
      console.error('[MyMAX IN err]', err);
      return false;
    }
  }

  const origAddEvent = WebSocket.prototype.addEventListener;
  WebSocket.prototype.addEventListener = function (type, listener, options) {
    if (type === 'message' && typeof listener === 'function') {
      const wrapped = function (e) {
        if (handleIncoming(e)) return;
        return listener.apply(this, arguments);
      };
      return origAddEvent.call(this, type, wrapped, options);
    }
    return origAddEvent.apply(this, arguments);
  };

  const wsDesc = Object.getOwnPropertyDescriptor(WebSocket.prototype, 'onmessage');
  if (wsDesc && wsDesc.set) {
    Object.defineProperty(WebSocket.prototype, 'onmessage', {
      set(fn) {
        if (typeof fn !== 'function') return wsDesc.set.call(this, fn);
        return wsDesc.set.call(this, function (e) {
          if (handleIncoming(e)) return;
          return fn.apply(this, arguments);
        });
      },
      get() { return wsDesc.get.call(this); }
    });
  }

  // ==================== @ЮЗЕРНЕЙМЫ, КОСМЕТИКА, КАРТОЧКА ПРОФИЛЯ И TIKTOK-БАННЕРЫ ====================

  function getMergedCosmetics() {
    return { ...state.remoteCosmetics, ...state.sharedProfiles, ...state.localCosmetics };
  }

  function findCosmeticFor(name, chatId, usernameQuery, explicitPhone = '') {
    const map = getMergedCosmetics();
    let userEntry = null;
    const cidStr = chatId !== undefined && chatId !== null ? String(chatId) : '';
    const mappedPeerId = cidStr ? (dialogToPeerId.get(cidStr) || '') : '';
    if (cidStr && map[cidStr]) userEntry = map[cidStr];
    if (!userEntry && cidStr && map[`id:${cidStr}`]) userEntry = map[`id:${cidStr}`];
    if (!userEntry && mappedPeerId && map[`id:${mappedPeerId}`]) userEntry = map[`id:${mappedPeerId}`];
    if (!userEntry && mappedPeerId && map[mappedPeerId]) userEntry = map[mappedPeerId];

    const nameKey = normalizeKey(name);
    const userKey = normalizeKey(usernameQuery);
    const titlePeers = nameKey ? titleToPeers.get(nameKey) : null;
    const uniqueTitlePeer = titlePeers && titlePeers.size === 1 ? Array.from(titlePeers)[0] : '';
    const nameAmbiguous = Boolean(titlePeers && titlePeers.size > 1);
    const metaById = (cidStr ? contactMetaCache.get(cidStr) : null) || (mappedPeerId ? contactMetaCache.get(mappedPeerId) : null) || (uniqueTitlePeer ? contactMetaCache.get(uniqueTitlePeer) : null);
    const metaByName = nameKey ? contactMetaCache.get(`name:${nameKey}`) : null;
    const explicitNormPhone = normalizePhone(explicitPhone);
    const builtinEntry = (explicitNormPhone && BUILTIN_PHONE_COSMETICS[explicitNormPhone] ? { ...BUILTIN_PHONE_COSMETICS[explicitNormPhone], phone: explicitNormPhone } : null) ||
      (cidStr && state.builtinDiscovered?.byId?.[cidStr]) ||
      (mappedPeerId && state.builtinDiscovered?.byId?.[mappedPeerId]) ||
      (nameKey && !nameAmbiguous && state.builtinDiscovered?.byName?.[nameKey]) ||
      null;
    const peerPhone = explicitNormPhone || builtinEntry?.phone || metaById?.phone || metaByName?.phone || '';

    if (!userEntry && uniqueTitlePeer) {
      userEntry = map[`id:${uniqueTitlePeer}`] || map[uniqueTitlePeer] || null;
    }

    if (!userEntry && peerPhone) {
      if (map[`phone:${peerPhone}`]) userEntry = map[`phone:${peerPhone}`];
      else {
        for (const entry of Object.values(map)) {
          if (entry && normalizePhone(entry.phone) === peerPhone) {
            userEntry = entry;
            break;
          }
        }
      }
    }

    if (!userEntry && userKey) {
      if (map[`@${userKey}`]) userEntry = map[`@${userKey}`];
      else if (map[userKey]) userEntry = map[userKey];
      else {
        for (const entry of Object.values(map)) {
          if (entry && normalizeKey(entry.username) === userKey) {
            userEntry = entry;
            break;
          }
        }
      }
    }

    if (!userEntry && nameKey && !nameAmbiguous) {
      if (map[nameKey]) userEntry = map[nameKey];
      else {
        for (const entry of Object.values(map)) {
          if (!entry) continue;
          if (normalizeKey(entry.target) === nameKey || normalizeKey(entry.username) === nameKey) {
            userEntry = entry;
            break;
          }
        }
      }
    }

    if (!userEntry && !builtinEntry) return null;
    if (!builtinEntry) return userEntry;
    if (!userEntry) return builtinEntry;
    return {
      ...builtinEntry,
      ...userEntry,
      badge: userEntry.badge && userEntry.badge !== 'none' ? userEntry.badge : builtinEntry.badge,
      title: userEntry.title || builtinEntry.title
    };
  }

  function isOwnCosmeticEntry(key, entry) {
    if (!entry) return false;
    const ownPhone = getOwnPhoneDigits();
    if (ownPhone && (key === `phone:${ownPhone}` || normalizePhone(entry.phone) === ownPhone)) return true;
    if (selfUserId && (key === `id:${selfUserId}` || String(entry.userId || '') === String(selfUserId))) return true;
    const ownName = normalizeKey(state.myProfile.name || '');
    const ownU = normalizeKey(state.myProfile.username || '');
    return Boolean(ownU && ownName && normalizeKey(entry.username) === ownU && normalizeKey(entry.target) === ownName);
  }

  function isUsernameTaken(username, excludeTargetKey = '') {
    const uKey = normalizeKey(username);
    if (!uKey) return false;
    const map = getMergedCosmetics();
    for (const [k, entry] of Object.entries(map)) {
      if (!entry) continue;
      if (excludeTargetKey && normalizeKey(k) === normalizeKey(excludeTargetKey)) continue;
      // Свои же записи (phone:/id:/@ник) не считаются «занятостью» — раньше собственный ник после сохранения показывался как «уже занят»
      if (isOwnCosmeticEntry(k, entry)) continue;
      if (normalizeKey(entry.username) === uKey) return true;
    }
    return false;
  }

  async function syncRemoteRegistry(silent = false) {
    const url = (state.remoteRegistryUrl || '').trim();
    if (!url) {
      if (!silent) showToast('ℹ Укажите URL общего JSON-реестра в админке');
      return false;
    }
    try {
      const sep = url.includes('?') ? '&' : '?';
      const res = await fetch(`${url}${sep}_t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const users = data && typeof data === 'object' ? (data.users || data) : {};
      if (users && typeof users === 'object') {
        state.remoteCosmetics = users;
        saveJSON(REMOTE_COSMETICS_KEY, users);
        applyCosmetics();
        if (!silent) showToast(`Реестр обновлён (${Object.keys(users).length})`);
        if (state.settingsOpen && state.activeTab === 'admin') renderSettingsContent();
        return true;
      }
    } catch (err) {
      if (!silent) showToast(`Ошибка загрузки реестра: ${err.message}`);
    }
    return false;
  }

  function getBannerSpec(cosmetic) {
    if (!cosmetic) return { kind: 'none', value: '' };
    if (cosmetic.bannerMediaKey && blobUrlCache.has(cosmetic.bannerMediaKey)) {
      const cached = blobUrlCache.get(cosmetic.bannerMediaKey);
      return { kind: cached.mediaType === 'video' ? 'video' : 'image', value: cached.url };
    }
    if (cosmetic.bannerUrl && /^https?:\/\//i.test(cosmetic.bannerUrl.trim())) {
      const cleanUrl = cosmetic.bannerUrl.trim().replace(/["'()\\]/g, '');
      const isVid = cosmetic.bannerMediaType === 'video' || /\.(mp4|webm|mov|m4v)(\?.*)?$/i.test(cleanUrl);
      return { kind: isVid ? 'video' : 'image', value: cleanUrl };
    }
    if (cosmetic.bannerDataUrl && /^data:image\//i.test(cosmetic.bannerDataUrl.trim())) {
      return { kind: 'image', value: cosmetic.bannerDataUrl.trim() };
    }
    const preset = BANNER_PRESETS[cosmetic.bannerPreset];
    if (preset && preset.css) return { kind: 'gradient', value: preset.css };
    return { kind: 'none', value: '' };
  }

  function buildBannerCss(cosmetic) {
    const spec = getBannerSpec(cosmetic);
    if (spec.kind === 'gradient') return spec.value;
    if (spec.kind === 'image') return `url("${spec.value}") center / cover no-repeat`;
    return '';
  }

  function stopBannerVideos(root = document) {
    if (!root?.querySelectorAll) return;
    root.querySelectorAll('video.mymax-banner-media').forEach((v) => {
      try {
        v.muted = true;
        v.defaultMuted = true;
        v.volume = 0;
        v.pause();
        v.removeAttribute('src');
        v.load();
      } catch {}
    });
  }

  function cleanupHiddenBannerVideos() {
    document.querySelectorAll('video.mymax-banner-media').forEach((v) => {
      try {
        v.muted = true;
        v.defaultMuted = true;
        v.volume = 0;
        const rect = v.getBoundingClientRect();
        const hiddenByProfile = document.body?.classList.contains('mymax-profile-open') && !v.closest('#mymax-profile-page');
        if (hiddenByProfile || rect.width === 0 || rect.height === 0) {
          v.pause();
        } else if (v.paused) {
          v.play?.().catch(() => {});
        }
      } catch {}
    });
  }

  function renderBannerLayer(containerEl, cosmetic, fallbackGradient = '') {
    if (!containerEl) return;
    const spec = getBannerSpec(cosmetic);
    stopBannerVideos(containerEl);
    containerEl.innerHTML = '';
    containerEl.style.background = '';

    if (spec.kind === 'video') {
      const vid = document.createElement('video');
      vid.className = 'mymax-banner-media';
      vid.muted = true;
      vid.defaultMuted = true;
      vid.volume = 0;
      vid.autoplay = true;
      vid.loop = true;
      vid.playsInline = true;
      vid.setAttribute('muted', '');
      vid.setAttribute('playsinline', '');
      vid.setAttribute('autoplay', '');
      vid.setAttribute('loop', '');
      vid.disableRemotePlayback = true;
      vid.addEventListener('volumechange', () => {
        if (!vid.muted || vid.volume !== 0) {
          vid.muted = true;
          vid.volume = 0;
        }
      });
      vid.addEventListener('ended', () => {
        try { vid.currentTime = 0; vid.play?.().catch(() => {}); } catch {}
      });
      let vidRetried = false;
      vid.addEventListener('error', () => {
        if (vidRetried || !vid.isConnected) return;
        vidRetried = true;
        setTimeout(() => {
          try { vid.src = `${spec.value}${spec.value.includes('?') ? '&' : '?'}r=${Date.now()}`; vid.play?.().catch(() => {}); } catch {}
        }, 400);
      });
      vid.src = spec.value;
      containerEl.appendChild(vid);
      vid.play?.().catch(() => {});
    } else if (spec.kind === 'image') {
      const img = document.createElement('img');
      img.className = 'mymax-banner-media';
      img.src = spec.value;
      img.alt = '';
      containerEl.appendChild(img);
    } else if (spec.kind === 'gradient') {
      containerEl.style.background = spec.value;
    } else if (fallbackGradient) {
      containerEl.style.background = fallbackGradient;
    }
  }

  function buildNicknameHtml(displayName, cosmetic) {
    let styleStr = '';
    let cls = '';
    if (cosmetic?.colorMode === 'solid' && cosmetic.color1) {
      styleStr = `color:${escapeHtml(cosmetic.color1)};`;
    } else if (cosmetic?.colorMode === 'gradient' && cosmetic.color1 && cosmetic.color2) {
      styleStr = `background:linear-gradient(90deg,${escapeHtml(cosmetic.color1)},${escapeHtml(cosmetic.color2)});-webkit-background-clip:text;-webkit-text-fill-color:transparent;`;
    } else if (cosmetic?.colorMode === 'rainbow') {
      cls = 'mymax-nick-rainbow';
    }
    const svg = BADGE_PRESETS[cosmetic?.badge]?.svg || '';
    const titleHtml = cosmetic?.title ? `<span class="mymax-user-title">${escapeHtml(cosmetic.title)}</span>` : '';
    return `<span class="${cls}" style="${styleStr}">${escapeHtml(displayName)}</span>${svg ? `<span class="mymax-verified-badge">${svg}</span>` : ''}${titleHtml}`;
  }

  // Модальная карточка профиля в стиле TikTok/Telegram (открывается по клику на галочку или @юзернейм)
  function openProfileCard(cosmetic, fallbackName = '', fallbackAvatarSrc = '') {
    if (!document.body) return;
    const old = document.getElementById('mymax-profile-modal-bg');
    if (old) old.remove();

    const currentChatId = /^\/-?\d+/.test(location.pathname) ? location.pathname.slice(1) : '';
    const displayName = cosmetic?.target || fallbackName || (cosmetic?.username ? `@${cosmetic.username}` : 'Пользователь MAX');
    const peerMeta = contactMetaCache.get(currentChatId) || contactMetaCache.get(`name:${normalizeKey(displayName)}`) || {};
    const unameClean = (cosmetic?.username || peerMeta.username || '').replace(/^@+/, '');
    const username = unameClean ? `@${unameClean}` : '';
    const bio = cosmetic?.bio || peerMeta.bio || 'Пользователь MyMAX Mod';
    const avaSrc = fallbackAvatarSrc || peerMeta.avatarUrl || '';
    const initial = (displayName.replace(/^@/, '')[0] || 'M').toUpperCase();

    const copySvg = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`;
    const bg = document.createElement('div');
    bg.id = 'mymax-profile-modal-bg';
    bg.innerHTML = `
      <div class="mymax-pcard" style="background:#000000;border:1px solid rgba(255,255,255,0.1);">
        <button class="mymax-pcard-close" id="mymax-pc-close" title="Закрыть">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>
        </button>
        <div class="mymax-pcard-banner" id="mymax-pcard-banner-slot"></div>
        <div class="mymax-pcard-body">
          <div class="mymax-pcard-ava-wrap">
            ${avaSrc
              ? `<img class="mymax-pcard-ava-img" src="${escapeHtml(avaSrc)}" alt="">`
              : `<div class="mymax-pcard-ava-fallback">${escapeHtml(initial)}</div>`}
          </div>
          <div class="mymax-pcard-name">${buildNicknameHtml(displayName, cosmetic)}</div>
          <div style="font-size:12px;color:#8e8e93;margin-top:2px;">Профиль MAX</div>
          <div style="width:100%;margin-top:12px;background:#141416;border:1px solid rgba(255,255,255,0.06);border-radius:18px;overflow:hidden;text-align:left;">
            <div style="padding:10px 14px;border-bottom:1px solid rgba(255,255,255,0.05);">
              <div style="font-size:14px;font-weight:500;color:#8e8e93;">Скрыт настройками приватности</div>
              <div style="font-size:11.5px;color:#6c727f;">Телефон</div>
            </div>
            <div style="padding:10px 14px;border-bottom:1px solid rgba(255,255,255,0.05);display:flex;justify-content:space-between;align-items:center;gap:8px;">
              <div>
                <div style="font-size:14px;font-weight:500;color:${username ? '#2AABEE' : '#8e8e93'};">${escapeHtml(username || 'Не указан')}</div>
                <div style="font-size:11.5px;color:#6c727f;">Имя пользователя</div>
              </div>
              ${username ? `<button class="mymax-btn-ghost" id="mymax-pc-copy-u" style="padding:5px 10px;border-radius:999px;font-size:12px;">${copySvg}</button>` : ''}
            </div>
            <div style="padding:10px 14px;">
              <div style="font-size:14px;font-weight:500;color:#f5f5f5;">${escapeHtml(bio)}</div>
              <div style="font-size:11.5px;color:#6c727f;">О себе</div>
            </div>
          </div>
          <div class="mymax-pcard-actions" style="margin-top:12px;">
            <button class="mymax-btn-ghost" id="mymax-pc-ok" style="flex:1;">Закрыть</button>
          </div>
        </div>
      </div>
    `;

    document.body.appendChild(bg);
    renderBannerLayer(bg.querySelector('#mymax-pcard-banner-slot'), cosmetic, 'linear-gradient(135deg, #1b2838 0%, #243b55 100%)');

    const close = () => bg.remove();
    bg.onclick = (e) => { if (e.target === bg) close(); };
    bg.querySelector('#mymax-pc-close').onclick = close;
    bg.querySelector('#mymax-pc-ok').onclick = close;

    const copyBtn = bg.querySelector('#mymax-pc-copy-u');
    if (copyBtn) {
      copyBtn.onclick = () => {
        navigator.clipboard?.writeText(username).then(() => showToast(`Скопировано: ${username}`)).catch(() => {});
      };
    }
  }

  function styleNameNode(textNode, cosmetic, showUsernamePill = false) {
    const nameContainer = textNode.closest('span.name') || textNode.parentElement;
    if (!nameContainer) return;

    const sig = cosmetic
      ? JSON.stringify([cosmetic.badge, cosmetic.colorMode, cosmetic.color1, cosmetic.color2, cosmetic.title, cosmetic.username, showUsernamePill])
      : 'none';
    if (textNode.dataset.mymaxCosmeticSig === sig) return;
    textNode.dataset.mymaxCosmeticSig = sig;

    textNode.style.color = '';
    textNode.style.background = '';
    textNode.style.webkitBackgroundClip = '';
    textNode.style.webkitTextFillColor = '';
    textNode.classList.remove('mymax-nick-rainbow');
    nameContainer.querySelectorAll('.mymax-verified-badge, .mymax-user-title, .mymax-username-pill').forEach((el) => el.remove());

    if (!cosmetic) return;

    if (cosmetic.colorMode === 'solid' && cosmetic.color1) {
      textNode.style.color = cosmetic.color1;
    } else if (cosmetic.colorMode === 'gradient' && cosmetic.color1 && cosmetic.color2) {
      textNode.style.background = `linear-gradient(90deg, ${cosmetic.color1}, ${cosmetic.color2})`;
      textNode.style.webkitBackgroundClip = 'text';
      textNode.style.webkitTextFillColor = 'transparent';
    } else if (cosmetic.colorMode === 'rainbow') {
      textNode.classList.add('mymax-nick-rainbow');
    }

    const badgeInfo = BADGE_PRESETS[cosmetic.badge];
    if (badgeInfo && badgeInfo.svg) {
      const badgeEl = document.createElement('span');
      badgeEl.className = 'mymax-verified-badge';
      badgeEl.title = cosmetic.title || badgeInfo.title;
      badgeEl.innerHTML = badgeInfo.svg;
      badgeEl.onclick = (ev) => {
        ev.stopPropagation();
        ev.preventDefault();
        const avaImg = nameContainer.closest('header, .topbar, .cell')?.querySelector('img.avatarImage')?.src || '';
        openProfileCard(cosmetic, (textNode.textContent || '').trim(), avaImg);
      };
      nameContainer.appendChild(badgeEl);
    }

    if (cosmetic.title) {
      const titleEl = document.createElement('span');
      titleEl.className = 'mymax-user-title';
      titleEl.textContent = cosmetic.title;
      nameContainer.appendChild(titleEl);
    }

    if (showUsernamePill && cosmetic.username) {
      const uEl = document.createElement('span');
      uEl.className = 'mymax-username-pill';
      uEl.textContent = `@${cosmetic.username}`;
      uEl.title = 'Открыть карточку профиля';
      uEl.onclick = (ev) => {
        ev.stopPropagation();
        ev.preventDefault();
        const avaImg = nameContainer.closest('header, .topbar, .cell')?.querySelector('img.avatarImage')?.src || '';
        openProfileCard(cosmetic, (textNode.textContent || '').trim(), avaImg);
      };
      nameContainer.appendChild(uEl);
    }
  }

  // Настоящий TikTok-баннер профиля позади аватарки (в карточке "Инфо" и в Настройках MAX -> Профиль)
  function styleProfileBannerBehindAvatar(headerEl, avatarComp, cosmetic) {
    if (!headerEl || !avatarComp) return;
    const spec = getBannerSpec(cosmetic);
    const sig = spec.kind !== 'none' ? `${spec.kind}:${spec.value?.slice(0, 120)}|${cosmetic?.bannerDataUrl?.length || 0}|${cosmetic?.username || ''}` : 'none';
    if (headerEl.dataset.mymaxProfileBannerSig === sig) return;
    headerEl.dataset.mymaxProfileBannerSig = sig;

    headerEl.querySelectorAll(':scope > .mymax-tt-profile-cover').forEach((el) => el.remove());
    headerEl.classList.remove('mymax-tt-profile-host');
    avatarComp.classList.remove('mymax-tt-profile-avatar');

    if (spec.kind === 'none') return;

    headerEl.classList.add('mymax-tt-profile-host');
    avatarComp.classList.add('mymax-tt-profile-avatar');

    const cover = document.createElement('div');
    cover.className = 'mymax-tt-profile-cover';
    renderBannerLayer(cover, cosmetic);
    headerEl.prepend(cover);
  }

  // Подсвечиваем известные @юзернеймы в сообщениях, чтобы клик по @юзернейму открывал карточку профиля
  function highlightMessageMentions() {
    const map = getMergedCosmetics();
    const knownUsers = new Set();
    Object.values(map).forEach((entry) => {
      if (entry?.username) knownUsers.add(normalizeKey(entry.username));
    });
    if (!knownUsers.size) return;

    document.querySelectorAll('main .bubbleContent span.text[data-message-markup]').forEach((el) => {
      if (el.dataset.mymaxMentionsDone === '1') return;
      const text = el.textContent || '';
      if (!text.includes('@')) return;

      const regex = /(?<![A-Za-zа-яА-ЯёЁ0-9_.@])@([a-zA-Zа-яА-ЯёЁ0-9_]{4,32})/g;
      let match;
      let hasKnown = false;
      while ((match = regex.exec(text)) !== null) {
        if (knownUsers.has(normalizeKey(match[1]))) {
          hasKnown = true;
          break;
        }
      }
      if (!hasKnown) return;

      el.dataset.mymaxMentionsDone = '1';
      // Безопасно заменяем только прямые текстовые узлы
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      const textNodes = [];
      let n;
      while ((n = walker.nextNode())) textNodes.push(n);

      textNodes.forEach((tn) => {
        const val = tn.nodeValue || '';
        if (!val.includes('@')) return;
        const frag = document.createDocumentFragment();
        let lastIdx = 0;
        regex.lastIndex = 0;
        let m;
        while ((m = regex.exec(val)) !== null) {
          const uKey = normalizeKey(m[1]);
          if (!knownUsers.has(uKey)) continue;
          if (m.index > lastIdx) frag.appendChild(document.createTextNode(val.slice(lastIdx, m.index)));
          const span = document.createElement('span');
          span.className = 'mymax-mention';
          span.textContent = m[0];
          span.onclick = (ev) => {
            ev.stopPropagation();
            const c = findCosmeticFor('', '', uKey);
            if (c) openProfileCard(c);
          };
          frag.appendChild(span);
          lastIdx = regex.lastIndex;
        }
        if (lastIdx > 0) {
          if (lastIdx < val.length) frag.appendChild(document.createTextNode(val.slice(lastIdx)));
          tn.replaceWith(frag);
        }
      });
    });
  }

  function detectOwnMaxName() {
    if (state.myProfile.name) return state.myProfile.name;
    const settingsProfileName = document.querySelector('aside .settingsTab .cell:first-child span[data-type="body-strong"]');
    if (settingsProfileName) {
      const n = (settingsProfileName.textContent || '').trim();
      if (n) {
        try { localStorage.setItem('mymax_own_name_cache', n); } catch {}
        return n;
      }
    }
    try { return localStorage.getItem('mymax_own_name_cache') || ''; } catch { return ''; }
  }

  function applyCosmetics() {
    if (!document.body) return;

    const currentChatId = /^\/-?\d+/.test(location.pathname) ? location.pathname.slice(1) : '';

    // 0. Встроенная галочка/VIP для собственного профиля в Настройках MAX (aside .settingsTab)
    const ownPreset = state.builtinDiscovered?.selfPhone ? BUILTIN_PHONE_COSMETICS[state.builtinDiscovered.selfPhone] : null;
    const ownProfileCellName = document.querySelector('aside .settingsTab .cell:first-child span[data-type="body-strong"]');
    if (ownProfileCellName && ownPreset && !ownProfileCellName.dataset.mymaxSelfBadgeDone) {
      const holder = ownProfileCellName.closest('div') || ownProfileCellName.parentElement;
      if (holder && !holder.querySelector('.mymax-verified-badge')) {
        ownProfileCellName.dataset.mymaxSelfBadgeDone = '1';
        const bInfo = BADGE_PRESETS[ownPreset.badge];
        if (bInfo?.svg) {
          const b = document.createElement('span');
          b.className = 'mymax-verified-badge';
          b.title = ownPreset.title || bInfo.title;
          b.innerHTML = bInfo.svg;
          ownProfileCellName.after(b);
          if (ownPreset.title) {
            const t = document.createElement('span');
            t.className = 'mymax-user-title';
            t.textContent = ownPreset.title;
            b.after(t);
          }
        }
      }
    }

    // 1. Ники + галочки в списках, шапке, профиле "Инфо", участниках
    const layoutPeerPhone = !currentChatId.startsWith('-') ? (document.querySelector('main .layout')?.dataset?.mymaxPeerPhone || '') : '';
    document.querySelectorAll('span.name > span.text').forEach((textNode) => {
      if (textNode.closest('#mymax-settings-page, #mymax-profile-modal-bg, #mymax-profile-page, #mymax-peer-profile-card')) return;
      const name = (textNode.textContent || '').trim();
      const inTopbarOrProfile = Boolean(textNode.closest('main .topbar, main header, main .layout'));
      const showPill = Boolean(textNode.closest('main .topbar, main header, main .layout'));
      // Не вешаем встроенные галочки на групповые чаты/каналы (где id отрицательный)
      const safeChatId = inTopbarOrProfile && currentChatId && !currentChatId.startsWith('-') ? currentChatId : '';
      const cosmetic = findCosmeticFor(name, safeChatId, '', inTopbarOrProfile ? layoutPeerPhone : '');
      styleNameNode(textNode, cosmetic, showPill);
    });

    // 2. Настоящий TikTok-баннер профиля позади аватарки в "Инфо" чата/профиля (main .layout header)
    document.querySelectorAll('main .layout header').forEach((headerEl) => {
      const av = headerEl.querySelector('.avatarComposition');
      if (!av) return;
      const nameEl = headerEl.querySelector('span.name > span.text');
      const name = (nameEl?.textContent || '').trim();
      const cosmetic = findCosmeticFor(name, currentChatId, '', layoutPeerPhone);
      styleProfileBannerBehindAvatar(headerEl, av, cosmetic);
    });

    // 3. Кликабельные @юзернеймы в сообщениях
    highlightMessageMentions();
  }

  function collectDetectedNames() {
    const names = new Set();
    if (state.myProfile.name) names.add(state.myProfile.name);
    const currentChat = getActiveChatTitle();
    if (currentChat && currentChat !== 'Чат MAX') names.add(currentChat);
    document.querySelectorAll('aside h3.title span.name > span.text, main header span.name > span.text, main .layout .cell span.name > span.text, aside .settingsTab .cell:first-child span[data-type="body-strong"]').forEach((el) => {
      const t = (el.textContent || '').trim();
      if (t && t.length <= 40 && !/^(Уведомления|Безопасность|Устройства|Мои истории|Папки|Оформление|Язык|Сочетания|MAX|Помощь|О приложении|Пригласить|Войти|MyMAX)/.test(t)) {
        names.add(t);
      }
    });
    return Array.from(names).slice(0, 14);
  }

  // ==================== ТЕМА TELEGRAM NIGHT И СТИЛИ ====================

  function tagTelegramLayout() {
    if (!document.body) return;

    const isChatOpen = Boolean(getCurrentChatId()) || Boolean(document.querySelector('main .history .scrollListContent, div.openedChat .history'));
    document.body.classList.toggle('mymax-chat-open', isChatOpen);
    document.body.classList.toggle('mymax-settings-open', Boolean(state.settingsOpen));
    document.body.classList.toggle('mymax-profile-open', Boolean(state.profileOpen));

    if (!state.tgTheme) {
      document.querySelectorAll('[data-tg-role]').forEach((el) => el.removeAttribute('data-tg-role'));
      return;
    }

    const setRole = (selector, role) => {
      const el = document.querySelector(selector);
      if (el && !el.closest('#mymax-settings-page, #mymax-del-modal-bg, #mymax-profile-modal-bg, #mymax-accounts-modal-bg, #mymax-auth-accounts-bar')) {
        el.setAttribute('data-tg-role', role);
      }
    };

    document.querySelectorAll('nav[data-tg-role="rail"]').forEach((el) => {
      if (window.innerWidth <= 900 && !el.classList.contains('tabbar')) el.removeAttribute('data-tg-role');
    });
    setRole(window.innerWidth <= 900 ? 'nav.tabbar' : 'div.app > nav:not(.tabbar), nav.navigation', 'rail');
    setRole('aside.aside, body > div > div > aside', 'chatlist');
    setRole('main .history, div.openedChat .history', 'chatbg');
    setRole('main .topbar, div.openedChat .topbar', 'header');
    setRole('main [data-testid="composer"], main .composerBarContainer', 'composer');

    document.querySelectorAll('aside button.cell--selected').forEach((el) => el.setAttribute('data-tg-role', 'chat-selected'));
    document.querySelectorAll('main [data-bubbles-variant="outgoing"] .bubble, main .message--isOut .bubble').forEach((el) => {
      el.setAttribute('data-tg-role', 'bubble-out');
    });
    document.querySelectorAll('main [data-bubbles-variant="incoming"] .bubble, main .message:not(.message--isOut) .bubble').forEach((el) => {
      el.setAttribute('data-tg-role', 'bubble-in');
    });
  }

  function applyStyles() {
    if (!document.head) return;

    const accent = ACCENTS[state.tgAccent] || ACCENTS.blue;

    if (!document.getElementById('mymax-base-css')) {
      const base = document.createElement('style');
      base.id = 'mymax-base-css';
      base.textContent = `
        main .history .scrollListContent > .mymax-deleted-msg {
          position: relative !important;
          display: block !important;
          width: 100% !important;
          height: auto !important;
          min-height: 0 !important;
          max-height: none !important;
          overflow: visible !important;
          transform: none !important;
          animation: none !important;
          transition: opacity 0.2s ease !important;
        }
        main .history .scrollListContent > .mymax-deleted-msg:last-child {
          padding-bottom: calc(var(--history-bottom-inset, 64px) + 20px) !important;
        }
        .mymax-deleted-msg {
          opacity: 0.78 !important;
          transition: opacity 0.2s ease !important;
          pointer-events: auto !important;
        }
        .mymax-deleted-msg:hover { opacity: 0.96 !important; }
        .mymax-ayu-del {
          display: inline-flex; align-items: center; justify-content: center;
          margin-right: 4px; opacity: 0.82; vertical-align: middle; line-height: 1;
          color: currentColor; flex-shrink: 0;
        }
        .mymax-ayu-del--float {
          margin: 4px 6px 2px auto;
          padding: 2px 6px; border-radius: 999px;
          background: rgba(0, 0, 0, 0.32); color: rgba(255, 255, 255, 0.85);
        }
        .mymax-phone-mask {
          filter: blur(5.5px);
          cursor: pointer;
          border-radius: 5px;
          padding: 0 3px;
          transition: filter 0.16s ease;
          display: inline-block;
        }
        .mymax-phone-mask.revealed,
        body.mymax-phones-visible .mymax-phone-mask {
          filter: none;
        }
        .mymax-restored-wrap {
          display: flex; width: 100%;
        }
        .mymax-restored-wrap--out { justify-content: flex-end; }
        .mymax-restored-wrap--in { justify-content: flex-start; }
        .mymax-restored-bubble {
          max-width: 72%; padding: 8px 12px 6px;
          border-radius: 16px; color: #f5f5f5;
          box-shadow: 0 2px 8px rgba(0, 0, 0, 0.22);
          display: flex; flex-direction: column; gap: 2px;
          font-size: 15px; line-height: 1.38;
          word-break: break-word; white-space: pre-wrap;
        }
        .mymax-restored-bubble--out { background: #2b5278; border-bottom-right-radius: 4px; }
        .mymax-restored-bubble--in { background: #182533; border-bottom-left-radius: 4px; }
        .mymax-restored-sender { font-size: 12px; font-weight: 700; color: #7cc0ff; }
        .mymax-restored-footer {
          display: flex; align-items: center; justify-content: flex-end; gap: 3px;
          margin-top: 1px; color: rgba(255, 255, 255, 0.62);
        }
        .mymax-restored-time { font-size: 11px; line-height: 1; }
        .mymax-edit-orig {
          margin-top: 5px; padding-top: 4px;
          border-top: 1px solid rgba(255, 255, 255, 0.12);
          font-size: 11.5px; color: rgba(255, 255, 255, 0.58);
          display: flex; flex-direction: column; gap: 2px;
        }
        .mymax-edit-orig-line {
          line-height: 1.3;
          word-break: break-word;
        }

        /* Галочки, цветные ники, @юзернеймы */
        .mymax-verified-badge {
          display: inline-flex; align-items: center; justify-content: center;
          margin-left: 5px; vertical-align: middle; flex-shrink: 0; cursor: pointer;
        }
        .mymax-user-title {
          display: inline-flex; align-items: center;
          margin-left: 6px; padding: 1px 6px; border-radius: 6px;
          font-size: 10px; font-weight: 700; letter-spacing: 0.2px;
          background: rgba(51, 144, 236, 0.22); color: #7cc0ff;
          border: 1px solid rgba(51, 144, 236, 0.35);
          vertical-align: middle;
        }
        .mymax-username-pill {
          display: inline-flex; align-items: center;
          margin-left: 6px; padding: 1px 7px; border-radius: 999px;
          font-size: 11px; font-weight: 600;
          background: rgba(255, 255, 255, 0.08); color: #7cc0ff;
          cursor: pointer; vertical-align: middle; transition: background 0.15s;
        }
        .mymax-username-pill:hover { background: rgba(51, 144, 236, 0.28); color: #fff; }
        .mymax-mention {
          color: #64b5f6; font-weight: 600; cursor: pointer;
          text-decoration: underline; text-decoration-color: rgba(100, 181, 246, 0.45);
        }
        .mymax-mention:hover { color: #90caf9; }

        @keyframes mymaxRainbow {
          0% { background-position: 0% 50%; }
          50% { background-position: 100% 50%; }
          100% { background-position: 0% 50%; }
        }
        .mymax-nick-rainbow {
          background: linear-gradient(90deg, #00f2ea, #5eb5f7, #c77dff, #ff0050, #ffbe0b, #00f2ea) !important;
          background-size: 260% 100% !important;
          -webkit-background-clip: text !important;
          -webkit-text-fill-color: transparent !important;
          animation: mymaxRainbow 5s linear infinite !important;
        }

        /* Настоящий TikTok-баннер профиля позади аватарки в окне "Инфо" */
        .mymax-tt-profile-host {
          position: relative !important;
          overflow: hidden !important;
          background: transparent !important;
          padding-top: 26px !important;
        }
        .mymax-tt-profile-host > *:not(.mymax-tt-profile-cover) {
          position: relative;
          z-index: 2;
        }
        .mymax-tt-profile-cover {
          position: absolute;
          top: 0; left: 0; right: 0;
          height: 118px;
          z-index: 0;
          pointer-events: none;
          border-radius: 0 0 18px 18px;
          overflow: hidden;
        }
        .mymax-banner-media {
          position: absolute; inset: 0;
          width: 100%; height: 100%;
          object-fit: cover; display: block;
          pointer-events: none;
        }
        .mymax-tt-profile-cover::after {
          content: '';
          position: absolute; inset: 0; z-index: 1;
          background: linear-gradient(to bottom, rgba(0,0,0,0.08) 45%, rgba(0,0,0,0.82) 100%);
        }
        .mymax-tt-profile-avatar {
          border-radius: 50% !important;
          border: 4px solid #000000 !important;
          box-shadow: 0 6px 24px rgba(0, 0, 0, 0.65) !important;
          background: #000000 !important;
        }

        /* Баннер и @юзернейм прямо в штатном "Редактировать профиль" MAX */
        .mymax-edit-profile-banner-wrap {
          position: relative !important;
          width: 100% !important;
          min-height: 152px !important;
          border-radius: 20px !important;
          overflow: hidden !important;
          display: flex !important;
          align-items: center !important;
          justify-content: center !important;
          padding: 26px 16px 18px !important;
          margin-bottom: 14px !important;
          background: #161f29 !important;
          border: 1px solid rgba(255, 255, 255, 0.08) !important;
          box-sizing: border-box !important;
        }
        .mymax-edit-profile-banner-wrap > *:not(.mymax-edit-profile-cover):not(.mymax-edit-banner-btn) {
          position: relative;
          z-index: 2;
        }
        .mymax-edit-profile-cover {
          position: absolute; inset: 0; z-index: 0;
          pointer-events: none; overflow: hidden;
        }
        .mymax-edit-profile-cover::after {
          content: ''; position: absolute; inset: 0; z-index: 1;
          background: linear-gradient(to bottom, rgba(0,0,0,0.08) 45%, rgba(14,22,33,0.68) 100%);
        }
        .mymax-edit-banner-btn {
          position: absolute; top: 10px; right: 12px; z-index: 4;
          border: 1px solid rgba(255, 255, 255, 0.18);
          background: rgba(14, 22, 33, 0.72); backdrop-filter: blur(10px);
          color: #fff; border-radius: 999px; padding: 6px 12px;
          font-size: 12px; font-weight: 600; cursor: pointer;
          display: inline-flex; align-items: center; gap: 5px;
          transition: background 0.15s, transform 0.15s;
        }
        .mymax-edit-banner-btn:hover { background: rgba(51, 144, 236, 0.85); transform: scale(1.03); }
        #mymax-native-profile-extras {
          width: 100%; display: flex; flex-direction: column; gap: 12px;
          margin: 12px 0; box-sizing: border-box;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        }
        .mymax-native-pill {
          background: rgba(255, 255, 255, 0.06);
          border: 1px solid rgba(255, 255, 255, 0.08);
          border-radius: 16px; padding: 12px 16px;
          display: flex; flex-direction: column; gap: 8px;
          box-sizing: border-box;
        }
        .mymax-native-pill:focus-within {
          border-color: var(--mymax-accent, #3390ec);
        }
        .mymax-native-pill-row {
          display: flex; align-items: center; justify-content: space-between; gap: 10px;
        }
        .mymax-native-input {
          background: transparent; border: none; outline: none;
          color: #fff; font-size: 15px; width: 100%;
          font-family: inherit;
        }
        .mymax-native-input::placeholder { color: rgba(255, 255, 255, 0.42); }
        .mymax-native-counter { font-size: 12px; color: rgba(255, 255, 255, 0.45); white-space: nowrap; }
        .mymax-native-mini-btns {
          display: flex; flex-wrap: wrap; gap: 6px; align-items: center;
        }
        .mymax-native-mini-btn {
          border: none; border-radius: 10px; padding: 7px 11px;
          background: rgba(255, 255, 255, 0.08); color: #e2e8f0;
          font-size: 12px; font-weight: 600; cursor: pointer;
          transition: background 0.15s;
        }
        .mymax-native-mini-btn:hover { background: rgba(255, 255, 255, 0.16); }
        .mymax-native-mini-btn.primary { background: var(--mymax-accent, #3390ec); color: #fff; }

        /* Карточка профиля TikTok / Telegram */
        #mymax-profile-modal-bg {
          position: fixed; inset: 0; z-index: 2147483647;
          background: rgba(0, 0, 0, 0.65); backdrop-filter: blur(8px);
          display: flex; align-items: center; justify-content: center;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        }
        .mymax-pcard {
          position: relative; width: 370px; max-width: 92vw;
          background: #17212b; color: #f5f5f5;
          border: 1px solid rgba(255, 255, 255, 0.12);
          border-radius: 22px; overflow: hidden;
          box-shadow: 0 22px 60px rgba(0, 0, 0, 0.78);
        }
        .mymax-pcard-close {
          position: absolute; top: 12px; right: 12px; z-index: 5;
          width: 30px; height: 30px; border-radius: 50%; border: none;
          background: rgba(0, 0, 0, 0.52); color: #fff; cursor: pointer;
          font-size: 14px; display: flex; align-items: center; justify-content: center;
        }
        .mymax-pcard-close:hover { background: rgba(0, 0, 0, 0.78); }
        .mymax-pcard-banner {
          width: 100%; height: 138px; position: relative; overflow: hidden;
        }
        .mymax-pcard-banner::after {
          content: ''; position: absolute; inset: 0; z-index: 1;
          background: linear-gradient(to bottom, rgba(0,0,0,0) 55%, rgba(23,33,43,0.92) 100%);
        }
        .mymax-pcard-body {
          padding: 0 20px 20px; display: flex; flex-direction: column;
          align-items: center; text-align: center; gap: 8px;
          margin-top: -50px; position: relative; z-index: 2;
        }
        .mymax-pcard-ava-wrap {
          width: 96px; height: 96px; border-radius: 50%;
          border: 4px solid #17212b; background: #242f3d;
          overflow: hidden; display: flex; align-items: center; justify-content: center;
          box-shadow: 0 8px 24px rgba(0, 0, 0, 0.55);
        }
        .mymax-pcard-ava-img { width: 100%; height: 100%; object-fit: cover; }
        .mymax-pcard-ava-fallback { font-size: 36px; font-weight: 800; color: #fff; }
        .mymax-pcard-name { font-size: 20px; font-weight: 800; display: flex; align-items: center; flex-wrap: wrap; justify-content: center; gap: 2px; }
        .mymax-pcard-uname {
          border: none; border-radius: 999px; padding: 4px 12px;
          background: rgba(51, 144, 236, 0.16); color: #7cc0ff;
          font-size: 13px; font-weight: 600; cursor: pointer;
          display: inline-flex; align-items: center; gap: 6px;
        }
        .mymax-pcard-uname:hover { background: rgba(51, 144, 236, 0.3); color: #fff; }
        .mymax-pcard-bio {
          font-size: 13px; color: #9ab0c4; line-height: 1.45;
          background: rgba(255,255,255,0.04); border-radius: 12px;
          padding: 8px 12px; width: 100%; box-sizing: border-box;
        }
        .mymax-pcard-actions { display: flex; gap: 8px; width: 100%; margin-top: 6px; }

        /* Превью TikTok-профиля в Настройках и Админке */
        .mymax-tt-profile-preview {
          border-radius: 16px; overflow: hidden; background: #0e1621;
          border: 1px solid rgba(255, 255, 255, 0.08);
        }
        .mymax-tt-profile-preview-cover {
          height: 106px; width: 100%; position: relative; overflow: hidden;
        }
        .mymax-tt-profile-preview-cover::after {
          content: ''; position: absolute; inset: 0; z-index: 1;
          background: linear-gradient(to bottom, rgba(0,0,0,0) 50%, rgba(14,22,33,0.88) 100%);
        }
        .mymax-tt-profile-preview-inner {
          padding: 0 16px 16px; margin-top: -38px;
          position: relative; z-index: 2;
          display: flex; flex-direction: column; align-items: center; text-align: center; gap: 5px;
        }
        .mymax-tt-profile-preview-ava {
          width: 72px; height: 72px; border-radius: 50%;
          border: 4px solid #0e1621; background: #242f3d;
          display: flex; align-items: center; justify-content: center;
          font-size: 26px; font-weight: 800; color: #fff;
          box-shadow: 0 6px 18px rgba(0,0,0,0.5);
        }

        /* Быстрая кнопка перехода в Настройки -> MyMAX Mod */
        #mymax-quick-btn {
          position: fixed; right: 16px; bottom: 74px; z-index: 2147483000;
          width: 40px; height: 40px; border-radius: 50%;
          border: 1px solid rgba(114, 178, 255, 0.38);
          background: rgba(23, 33, 43, 0.86); backdrop-filter: blur(12px);
          color: #52a8ff;
          display: flex; align-items: center; justify-content: center;
          box-shadow: 0 6px 18px rgba(0, 0, 0, 0.42);
          cursor: pointer; transition: transform 0.2s ease, opacity 0.2s ease;
          opacity: 0.78;
        }
        #mymax-quick-btn:hover { transform: scale(1.1); opacity: 1; }

        /* Страница настроек мода внутри MAX */
        #mymax-settings-page {
          position: absolute; inset: 0; z-index: 30;
          background: var(--mymax-bg, #000000);
          color: #f5f5f5;
          display: flex; flex-direction: column;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
          overflow: hidden;
        }
        .mymax-sp-header {
          min-height: 56px; padding: 10px 20px;
          display: flex; align-items: center; justify-content: space-between; gap: 12px;
          background: rgba(16, 16, 20, 0.92);
          border-bottom: 1px solid rgba(255, 255, 255, 0.07);
          backdrop-filter: blur(18px);
          flex-shrink: 0;
        }
        .mymax-sp-back {
          border: none; border-radius: 999px;
          width: 36px; height: 36px; padding: 0;
          background: rgba(255, 255, 255, 0.08); color: #e2e8f0;
          display: inline-flex; align-items: center; justify-content: center;
          cursor: pointer; flex-shrink: 0; transition: background 0.15s;
          -webkit-tap-highlight-color: transparent;
        }
        .mymax-sp-back:hover { background: rgba(255, 255, 255, 0.16); color: #fff; }
        .mymax-sp-ver {
          font-size: 11px; font-weight: 600; color: #8e8e93;
          background: rgba(255, 255, 255, 0.08);
          padding: 3px 8px; border-radius: 999px; white-space: nowrap;
        }
        .mymax-sp-tabs {
          display: flex; gap: 6px; padding: 9px 20px;
          background: #0a0a0c; border-bottom: 1px solid rgba(255, 255, 255, 0.06);
          overflow-x: auto; flex-shrink: 0;
          scrollbar-width: none; -ms-overflow-style: none;
        }
        .mymax-sp-tabs::-webkit-scrollbar { display: none; }
        .mymax-sp-tab {
          border: none; border-radius: 999px; padding: 8px 14px;
          background: rgba(255, 255, 255, 0.06); color: #a1a1aa;
          font-size: 13px; font-weight: 600; cursor: pointer; white-space: nowrap;
          transition: all 0.15s ease;
          -webkit-tap-highlight-color: transparent;
        }
        .mymax-sp-tab:hover { background: rgba(255, 255, 255, 0.12); color: #fff; }
        .mymax-sp-tab.active { background: var(--mymax-accent, #2AABEE); color: #fff; }
        .mymax-sp-body {
          flex: 1; overflow-y: auto; padding: 18px 20px 38px;
          display: flex; flex-direction: column; gap: 12px;
          max-width: 760px; width: 100%; margin: 0 auto; box-sizing: border-box;
        }
        .mymax-card {
          background: #141416; border: 1px solid rgba(255, 255, 255, 0.06);
          border-radius: 18px; padding: 14px 16px;
          display: flex; flex-direction: column; gap: 8px;
        }
        .mymax-card-title {
          font-size: 11px; font-weight: 700; text-transform: uppercase;
          letter-spacing: 0.7px; color: var(--mymax-accent, #5eb5f7);
          margin-bottom: 2px;
        }
        .mymax-row {
          display: flex; justify-content: space-between; align-items: center; gap: 14px;
          padding: 11px 12px; border-radius: 11px; cursor: pointer;
          background: rgba(255, 255, 255, 0.03); transition: background 0.15s;
          -webkit-tap-highlight-color: transparent;
          user-select: none;
        }
        .mymax-row:hover { background: rgba(255, 255, 255, 0.065); }
        .mymax-row-info { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
        .mymax-row-info span { font-size: 14px; font-weight: 500; color: #f1f5f9; line-height: 1.3; }
        .mymax-row-info small { font-size: 12px; color: #7f91a4; line-height: 1.35; }
        .mymax-row input[type="checkbox"] {
          appearance: none; -webkit-appearance: none;
          position: relative; width: 42px; height: 24px;
          border-radius: 999px; background: rgba(255, 255, 255, 0.16);
          border: 1px solid rgba(255, 255, 255, 0.08);
          cursor: pointer; flex-shrink: 0; margin: 0;
          transition: background 0.2s ease, border-color 0.2s ease;
          -webkit-tap-highlight-color: transparent;
        }
        .mymax-row input[type="checkbox"]::after {
          content: ''; position: absolute; top: 2px; left: 2px;
          width: 18px; height: 18px; border-radius: 50%;
          background: #fff; box-shadow: 0 1px 4px rgba(0, 0, 0, 0.35);
          transition: transform 0.2s cubic-bezier(0.22, 1, 0.36, 1);
        }
        .mymax-row input[type="checkbox"]:checked {
          background: var(--mymax-accent, #3390ec);
          border-color: var(--mymax-accent, #3390ec);
        }
        .mymax-row input[type="checkbox"]:checked::after {
          transform: translateX(18px);
        }
        @media (max-width: 900px) {
          html, body {
            max-width: 100vw !important;
            overflow-x: hidden !important;
            -webkit-text-size-adjust: 100% !important;
          }
          /* Оптимизация списка чатов и ширины/обрезки текста на телефоне */
          aside .cell {
            padding-left: 10px !important;
            padding-right: 10px !important;
          }
          aside .cell h3.title,
          aside .cell .title {
            max-width: 100% !important;
            overflow: hidden !important;
          }
          aside .cell .text,
          aside .scrollListContent .cell span.text:not(.name *) {
            display: -webkit-box !important;
            -webkit-line-clamp: 2 !important;
            -webkit-box-orient: vertical !important;
            overflow: hidden !important;
            text-overflow: ellipsis !important;
            line-height: 1.32 !important;
            max-height: 2.68em !important;
            word-break: break-word !important;
          }
          /* Оптимизация пузырей и отступов чата под экран телефона */
          main .history [role="listitem"].block {
            padding-left: 8px !important;
            padding-right: 8px !important;
          }
          main .message[style*="max-width: 70%"],
          .mymax-restored-bubble {
            max-width: 86% !important;
          }
          main .bubbleContent span.text,
          .mymax-restored-text {
            overflow-wrap: anywhere !important;
            word-break: break-word !important;
          }
          main .topbar {
            padding-left: 8px !important;
            padding-right: 8px !important;
            min-height: 52px !important;
          }
          #mymax-settings-page {
            position: fixed; inset: 0; z-index: 2147482500;
          }
          .mymax-sp-header { min-height: 52px; padding: 8px 12px; }
          .mymax-sp-tabs { padding: 8px 12px; gap: 6px; }
          .mymax-sp-tab { padding: 8px 13px; font-size: 13px; }
          .mymax-sp-body {
            padding: 12px 12px calc(28px + env(safe-area-inset-bottom, 0px));
            gap: 10px;
          }
          .mymax-card { padding: 12px; border-radius: 14px; }
          .mymax-row { padding: 11px 10px; gap: 12px; }
          .mymax-row-info span { font-size: 14px; }
          .mymax-row-info small { font-size: 11.5px; }
          .mymax-grid2 { grid-template-columns: 1fr; }
          .mymax-native-mini-btns {
            display: grid !important;
            grid-template-columns: 1fr 1fr;
            gap: 8px !important;
          }
          .mymax-native-mini-btn {
            min-height: 38px;
            display: flex; align-items: center; justify-content: center;
            text-align: center;
          }
          #mymax-del-modal-bg { align-items: flex-end; }
          .mymax-modal {
            width: 100%; max-width: 100%;
            border-radius: 20px 20px 0 0;
            border-bottom: none;
            padding: 14px 16px calc(20px + env(safe-area-inset-bottom, 0px));
          }
          .mymax-modal::before {
            content: ''; display: block;
            width: 36px; height: 4px; border-radius: 999px;
            background: rgba(255, 255, 255, 0.2);
            margin: 0 auto 4px;
          }
          .mymax-mbtn { min-height: 46px; }
          #mymax-quick-btn { right: 10px; bottom: 76px; width: 34px; height: 34px; opacity: 0.72; }
        }
        /* Кнопка "Профиль" вместо "Звонки" в нижней панели навигации */
        [data-mymax-profile-tab="1"] > :not(.mymax-nav-profile-overlay) {
          display: none !important;
        }
        .mymax-nav-profile-overlay {
          display: flex; flex-direction: column; align-items: center; justify-content: center;
          gap: 3px; width: 100%; height: 100%; pointer-events: none;
        }
        .mymax-nav-prof-ava {
          width: 24px; height: 24px; border-radius: 50%; overflow: hidden;
          display: inline-flex; align-items: center; justify-content: center;
          background: linear-gradient(135deg, #2AABEE 0%, #1E6FD9 100%);
          color: #ffffff; font-size: 11.5px; font-weight: 700;
          border: 1.5px solid rgba(255, 255, 255, 0.22);
          flex-shrink: 0;
        }
        .mymax-nav-prof-ava img {
          width: 100%; height: 100%; object-fit: cover; display: block;
        }
        .mymax-nav-prof-lbl {
          font-size: 11px; font-weight: 500; line-height: 1.1; white-space: nowrap;
        }
        body.mymax-profile-open [data-mymax-profile-tab="1"].mymax-nav-active .mymax-nav-prof-ava {
          border-color: var(--mymax-accent, #2AABEE);
        }
        /* Экран Профиля в стиле Telegram Android — оставляет снизу видимой нижнюю панель nav.tabbar */
        #mymax-profile-page {
          position: fixed;
          top: 0; left: 0; right: 0;
          bottom: calc(74px + env(safe-area-inset-bottom, 0px));
          z-index: 20;
          background: #000000; color: #ffffff;
          overflow-y: auto; overflow-x: hidden;
          font-family: Roboto, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
          padding: calc(14px + env(safe-area-inset-top, 0px)) 14px 20px;
          box-sizing: border-box;
        }
        @media (min-width: 901px) {
          #mymax-profile-page { left: 76px; bottom: 0; padding-bottom: 32px; }
        }
        div.tabbar {
          position: relative !important;
          z-index: 30 !important;
        }
        body.mymax-profile-open aside.aside,
        body.mymax-profile-open > div > div > aside,
        body.mymax-profile-open main {
          visibility: hidden !important;
          pointer-events: none !important;
        }
        #mymax-peer-profile-card {
          margin: 8px 12px 12px;
          background: #141416;
          border: 1px solid rgba(255, 255, 255, 0.06);
          border-radius: 20px;
          overflow: hidden;
          font-family: Roboto, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        }
        #mymax-peer-profile-card .mymax-ppc-row {
          padding: 12px 16px;
          border-bottom: 1px solid rgba(255, 255, 255, 0.05);
          display: flex;
          flex-direction: column;
          gap: 2px;
        }
        #mymax-peer-profile-card .mymax-ppc-row:last-child { border-bottom: none; }
        #mymax-peer-profile-card .mymax-ppc-val {
          font-size: 14.5px; font-weight: 500; color: #ffffff; word-break: break-word;
        }
        #mymax-peer-profile-card .mymax-ppc-lbl {
          font-size: 12px; color: #8e8e93;
        }
        .mymax-pp-topbar {
          width: 100%; display: flex; align-items: center; justify-content: space-between;
          margin-bottom: -4px;
        }
        .mymax-pp-back-btn {
          width: 38px; height: 38px; border-radius: 50%;
          border: 1px solid rgba(255, 255, 255, 0.10);
          background: #141416; color: #ffffff;
          display: inline-flex; align-items: center; justify-content: center;
          cursor: pointer; -webkit-tap-highlight-color: transparent;
        }
        .mymax-pp-back-btn:active { background: #1e1e22; }
        .mymax-pp-wrap {
          max-width: 480px; margin: 0 auto;
          display: flex; flex-direction: column; align-items: center; gap: 14px;
        }
        .mymax-pp-avatar {
          width: 92px; height: 92px; border-radius: 50%; overflow: hidden;
          display: flex; align-items: center; justify-content: center;
          background: linear-gradient(135deg, #2AABEE 0%, #1E6FD9 100%);
          color: #ffffff; font-size: 36px; font-weight: 700;
          box-shadow: 0 8px 24px rgba(0, 0, 0, 0.55);
          cursor: pointer; position: relative;
        }
        .mymax-pp-avatar img { width: 100%; height: 100%; object-fit: cover; display: block; }
        .mymax-pp-name-row {
          display: flex; align-items: center; justify-content: center; gap: 5px;
          font-size: 22px; font-weight: 700; line-height: 1.2; text-align: center;
        }
        .mymax-pp-status {
          font-size: 13px; color: #8e8e93; margin-top: -8px;
        }
        .mymax-pp-actions {
          width: 100%; display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px;
        }
        .mymax-pp-act {
          background: #141416; border: 1px solid rgba(255, 255, 255, 0.05);
          border-radius: 16px; padding: 12px 6px;
          color: #ffffff; cursor: pointer;
          display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px;
          font-size: 12px; font-weight: 500; text-align: center;
          -webkit-tap-highlight-color: transparent;
          transition: background 0.14s ease;
        }
        .mymax-pp-act:hover, .mymax-pp-act:active { background: #1c1c20; }
        .mymax-pp-info-card {
          width: 100%; background: #141416;
          border: 1px solid rgba(255, 255, 255, 0.05);
          border-radius: 20px; overflow: hidden; box-sizing: border-box;
        }
        .mymax-pp-info-row {
          padding: 12px 16px;
          border-bottom: 1px solid rgba(255, 255, 255, 0.05);
          display: flex; flex-direction: column; gap: 2px;
        }
        .mymax-pp-info-row:last-child { border-bottom: none; }
        .mymax-pp-info-val { font-size: 15px; font-weight: 500; color: #ffffff; word-break: break-word; }
        .mymax-pp-info-lbl { font-size: 12px; color: #8e8e93; }
        .mymax-pp-seg {
          display: inline-flex; padding: 4px; border-radius: 999px;
          background: #141416; border: 1px solid rgba(255, 255, 255, 0.06); gap: 4px;
        }
        .mymax-pp-seg button {
          border: none; border-radius: 999px; padding: 8px 16px;
          background: transparent; color: #8e8e93;
          font-size: 13px; font-weight: 600; cursor: pointer;
          -webkit-tap-highlight-color: transparent;
        }
        .mymax-pp-seg button.active {
          background: rgba(42, 171, 238, 0.16); color: #2AABEE;
        }
        .mymax-pp-feed {
          width: 100%; display: flex; flex-direction: column; gap: 8px;
          padding-top: 6px;
        }
        .mymax-pp-empty {
          text-align: center; padding: 16px 12px;
          display: flex; flex-direction: column; gap: 6px; align-items: center;
        }
        .mymax-grid2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 10px; }
        .mymax-field { display: flex; flex-direction: column; gap: 5px; }
        .mymax-field label { font-size: 12px; color: #9ab0c4; font-weight: 600; }
        .mymax-input, .mymax-select {
          background: #141416; color: #f5f5f5;
          border: 1px solid rgba(255, 255, 255, 0.12);
          border-radius: 10px; padding: 9px 12px; font-size: 14px;
          min-height: 40px;
          outline: none; width: 100%; box-sizing: border-box;
        }
        .mymax-input:focus, .mymax-select:focus { border-color: var(--mymax-accent, #3390ec); }
        .mymax-btn-primary {
          background: var(--mymax-accent, #3390ec); color: #fff;
          border: none; border-radius: 10px; padding: 10px 14px;
          font-size: 13px; font-weight: 600; cursor: pointer;
          -webkit-tap-highlight-color: transparent;
        }
        .mymax-btn-primary:hover { filter: brightness(1.1); }
        .mymax-btn-ghost {
          background: rgba(255, 255, 255, 0.08); color: #dbe5ef;
          border: none; border-radius: 10px; padding: 10px 14px;
          font-size: 13px; font-weight: 600; cursor: pointer;
          -webkit-tap-highlight-color: transparent;
        }
        .mymax-btn-ghost:hover { background: rgba(255, 255, 255, 0.14); }
        .mymax-btn-danger {
          background: rgba(255, 85, 85, 0.18); color: #ff8080;
          border: none; border-radius: 8px; padding: 6px 10px;
          font-size: 12px; font-weight: 600; cursor: pointer;
        }
        .mymax-chip {
          background: rgba(51, 144, 236, 0.14); color: #8bc6ff;
          border: 1px solid rgba(51, 144, 236, 0.3);
          border-radius: 999px; padding: 4px 10px;
          font-size: 12px; cursor: pointer;
        }
        .mymax-chip:hover { background: rgba(51, 144, 236, 0.28); color: #fff; }

        /* Модалка удаления */
        #mymax-del-modal-bg,
        #mymax-accounts-modal-bg {
          position: fixed; inset: 0; z-index: 2147483647;
          background: rgba(0, 0, 0, 0.58); backdrop-filter: blur(6px);
          display: flex; align-items: center; justify-content: center;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        }
        .mymax-acc-sheet {
          width: 390px; max-width: 92vw; max-height: 82vh;
          background: #17212b; color: #f5f5f5;
          border: 1px solid rgba(255, 255, 255, 0.1);
          border-radius: 18px; padding: 16px;
          display: flex; flex-direction: column; gap: 12px;
          box-shadow: 0 20px 50px rgba(0, 0, 0, 0.72);
          box-sizing: border-box;
        }
        .mymax-acc-header {
          display: flex; align-items: center; justify-content: space-between; gap: 10px;
        }
        .mymax-acc-list {
          display: flex; flex-direction: column; gap: 6px;
          overflow-y: auto; max-height: 48vh; padding-right: 2px;
        }
        .mymax-acc-item {
          display: flex; align-items: center; gap: 12px;
          padding: 10px 12px; border-radius: 12px;
          background: rgba(255, 255, 255, 0.04);
          border: 1px solid transparent;
          cursor: pointer; transition: background 0.15s, border-color 0.15s;
          -webkit-tap-highlight-color: transparent;
        }
        .mymax-acc-item:hover { background: rgba(255, 255, 255, 0.08); }
        .mymax-acc-item.active {
          background: rgba(51, 144, 236, 0.14);
          border-color: rgba(51, 144, 236, 0.45);
        }
        .mymax-acc-ava {
          width: 40px; height: 40px; border-radius: 50%; flex-shrink: 0;
          background: #243447; color: #fff; font-weight: 700; font-size: 16px;
          display: flex; align-items: center; justify-content: center;
          border: 2px solid transparent;
        }
        .mymax-acc-item.active .mymax-acc-ava {
          background: var(--mymax-accent, #3390ec);
          border-color: rgba(255, 255, 255, 0.25);
        }
        .mymax-acc-meta { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
        .mymax-acc-name {
          font-size: 14px; font-weight: 600; color: #f1f5f9;
          white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
        }
        .mymax-acc-sub {
          font-size: 12px; color: #8fa3b8;
          white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
        }
        .mymax-acc-del {
          width: 32px; height: 32px; border-radius: 8px; border: none;
          background: rgba(255, 85, 85, 0.12); color: #ff8080;
          display: flex; align-items: center; justify-content: center;
          cursor: pointer; flex-shrink: 0; -webkit-tap-highlight-color: transparent;
        }
        .mymax-acc-del:hover { background: rgba(255, 85, 85, 0.25); color: #fff; }
        #mymax-auth-accounts-bar {
          position: fixed; left: 50%; bottom: calc(18px + env(safe-area-inset-bottom, 0px));
          transform: translateX(-50%); z-index: 2147483000;
          display: flex; align-items: center;
        }
        .mymax-auth-switch-btn {
          border: 1px solid rgba(255, 255, 255, 0.16);
          background: rgba(23, 33, 43, 0.94); backdrop-filter: blur(12px);
          color: #e2e8f0; border-radius: 999px; padding: 10px 18px;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
          font-size: 13px; font-weight: 600; cursor: pointer;
          display: inline-flex; align-items: center; gap: 8px;
          box-shadow: 0 8px 28px rgba(0, 0, 0, 0.48);
          -webkit-tap-highlight-color: transparent;
        }
        @media (max-width: 900px) {
          #mymax-accounts-modal-bg { align-items: flex-end; }
          .mymax-acc-sheet {
            width: 100%; max-width: 100%;
            border-radius: 20px 20px 0 0;
            border-bottom: none;
            padding: 14px 16px calc(20px + env(safe-area-inset-bottom, 0px));
          }
          .mymax-acc-sheet::before {
            content: ''; display: block;
            width: 36px; height: 4px; border-radius: 999px;
            background: rgba(255, 255, 255, 0.2);
            margin: 0 auto 2px;
          }
        }
        .mymax-modal {
          width: 340px; max-width: 90vw;
          background: #17212b; color: #fff;
          border: 1px solid rgba(255,255,255,0.12);
          border-radius: 18px; padding: 18px;
          display: flex; flex-direction: column; gap: 10px;
          box-shadow: 0 18px 45px rgba(0,0,0,0.7);
        }
        .mymax-modal-title { font-size: 16px; font-weight: 700; }
        .mymax-modal-preview {
          font-size: 12px; color: #c7d4e0;
          background: rgba(255,255,255,0.05); border-left: 3px solid #3390ec;
          border-radius: 6px; padding: 6px 9px;
          max-height: 60px; overflow: hidden; word-break: break-word;
        }
        .mymax-modal-desc { font-size: 13px; color: #9aa7b4; }
        .mymax-mbtn {
          border: none; border-radius: 12px; padding: 10px 12px;
          cursor: pointer; font-size: 13px; font-weight: 600;
          display: flex; flex-direction: column; align-items: center; gap: 2px;
        }
        .mymax-mbtn:hover { filter: brightness(1.12); }
        .mymax-mbtn.primary { background: #3390ec; color: #fff; }
        .mymax-mbtn.primary small { font-weight: 400; font-size: 11px; opacity: 0.85; }
        .mymax-mbtn.danger { background: rgba(239, 83, 80, 0.18); color: #ff6b6b; }
        .mymax-mbtn.ghost { background: rgba(255,255,255,0.06); color: #ccc; }

        #mymax-toast {
          position: fixed;
          top: calc(env(safe-area-inset-top, 0px) + 12px);
          left: 50%;
          transform: translate(-50%, -140%);
          opacity: 0;
          z-index: 2147483647;
          max-width: calc(100vw - 28px);
          width: max-content;
          text-align: center;
          white-space: normal;
          line-height: 1.3;
          background: rgba(23, 33, 43, 0.96); color: #fff;
          border: 1px solid rgba(82, 136, 193, 0.45);
          padding: 9px 16px; border-radius: 16px;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
          font-size: 13px; font-weight: 500;
          box-shadow: 0 8px 24px rgba(0,0,0,0.5);
          transition: transform 0.22s ease, opacity 0.22s ease;
          pointer-events: none;
        }
        #mymax-toast.show {
          transform: translate(-50%, 0);
          opacity: 1;
        }
      `;
      document.head.appendChild(base);
    }

    const fontSpec = FONT_PRESETS[state.fontFamily] || FONT_PRESETS.default;
    let gfLink = document.getElementById('mymax-gfont-link');
    if (fontSpec.gf) {
      const href = `https://fonts.googleapis.com/css2?family=${fontSpec.gf}&display=swap`;
      if (!gfLink) {
        gfLink = document.createElement('link');
        gfLink.id = 'mymax-gfont-link';
        gfLink.rel = 'stylesheet';
        document.head.appendChild(gfLink);
      }
      if (gfLink.href !== href) gfLink.href = href;
    } else if (gfLink) {
      gfLink.remove();
    }

    const customFontSrc = blobUrlCache.get(CUSTOM_FONT_MEDIA_KEY)?.url || localStorage.getItem('mymax_custom_font_dataurl') || '';
    const customFontFaceCss = (state.fontFamily === 'custom' && customFontSrc)
      ? `@font-face { font-family: "MyMAXCustomFont"; src: url("${customFontSrc.replace(/["'()\\]/g, '')}"); font-display: swap; }`
      : '';
    const activeFontCss = fontSpec.css && (state.fontFamily !== 'custom' || customFontSrc)
      ? `html, body, body * { font-family: ${fontSpec.css} !important; }`
      : '';

    let dynStyle = document.getElementById('mymax-dyn-css');
    if (!dynStyle) {
      dynStyle = document.createElement('style');
      dynStyle.id = 'mymax-dyn-css';
      document.head.appendChild(dynStyle);
    }
    const nextDynCss = `
      :root {
        --mymax-accent: ${accent.main};
        --mymax-bubble-r: ${state.bubbleRadius}px;
      }
      ${customFontFaceCss}
      ${activeFontCss}
      ${state.fontSize > 0 ? `main .bubbleContent span.text { font-size: ${state.fontSize}px !important; line-height: 1.42 !important; }` : ''}
      ${state.bubbleRadius !== 16 ? `
        main [data-bubbles-variant="incoming"] .bubble,
        main .message:not(.message--isOut) .bubble,
        .mymax-restored-bubble--in {
          border-radius: ${state.bubbleRadius}px ${state.bubbleRadius}px ${state.bubbleRadius}px 4px !important;
        }
        main [data-bubbles-variant="outgoing"] .bubble,
        main .message--isOut .bubble,
        .mymax-restored-bubble--out {
          border-radius: ${state.bubbleRadius}px ${state.bubbleRadius}px 4px ${state.bubbleRadius}px !important;
        }
      ` : ''}
      ${state.compactList ? `
        aside .scrollListContent .cell {
          padding-top: 6px !important;
          padding-bottom: 6px !important;
          min-height: 58px !important;
        }
        aside .scrollListContent .cell .avatar {
          transform: scale(0.9);
        }
      ` : ''}
      ${state.privacyBlur ? `
        aside .scrollListContent, main .history .scrollListContent {
          filter: blur(8px) !important;
          transition: filter 0.2s ease !important;
        }
        aside .scrollListContent:hover, main .history .scrollListContent:hover {
          filter: none !important;
        }
      ` : ''}
    `;
    if (dynStyle.textContent !== nextDynCss) {
      dynStyle.textContent = nextDynCss;
    }

    const customWallSrc = blobUrlCache.get(WALLPAPER_MEDIA_KEY)?.url || localStorage.getItem('mymax_wall_dataurl') || '';

    let tgStyle = document.getElementById('mymax-tg-css');
    if (state.tgTheme) {
      if (!tgStyle) {
        tgStyle = document.createElement('style');
        tgStyle.id = 'mymax-tg-css';
        document.head.appendChild(tgStyle);
      }

      const wallpaperCss = (state.tgWallpaper === 'custom' && customWallSrc)
        ? `background-color: #000000 !important;`
        : state.tgWallpaper === 'pattern'
          ? `
            background-color: #000000 !important;
            background-image:
              radial-gradient(circle at 18% 20%, ${accent.soft} 0%, transparent 45%),
              radial-gradient(circle at 82% 82%, rgba(42, 171, 238, 0.08) 0%, transparent 50%),
              radial-gradient(rgba(255, 255, 255, 0.032) 1px, transparent 1px),
              radial-gradient(rgba(255, 255, 255, 0.018) 1.5px, transparent 1.5px) !important;
            background-size: 100% 100%, 100% 100%, 26px 26px, 52px 52px !important;
            background-position: 0 0, 0 0, 0 0, 13px 13px !important;
          `
          : state.tgWallpaper === 'glow'
            ? `
              background-color: #000000 !important;
              background-image:
                radial-gradient(circle at 20% 20%, ${accent.soft} 0%, transparent 52%),
                radial-gradient(circle at 80% 80%, rgba(135, 116, 225, 0.14) 0%, transparent 52%) !important;
            `
            : `background: #000000 !important;`;

      const nextTgCss = `
        :root, html, body {
          --button-primary: ${accent.main} !important;
          --states-button-primary-hover: ${accent.hover} !important;
          --stroke-themed: ${accent.main} !important;
          --mymax-bg: #000000 !important;
          --background-primary: #000000 !important;
          --background-secondary: #000000 !important;
          --background-surface-primary: #000000 !important;
          --background-surface-ground: #000000 !important;
          --background-surface-secondary: #000000 !important;
          --background-surface-card: #141416 !important;
          --background-surface-neutral: #1c1c1e !important;
          --background-accent-neutral: #2c2c2e !important;
          --background-accent-neutral-fade: rgba(255, 255, 255, 0.08) !important;
        }
        /* Pitch-Black OLED база как на скриншотах Telegram Android */
        html, html body, html body main, html body main > .content, html body main .wrapper, html body main .page {
          background: #000000 !important;
          color: #ffffff !important;
          font-family: Roboto, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif !important;
        }

        /* Десктопный рельс (не трогаем на мобильном экранах <= 900px) */
        @media (min-width: 901px) {
          html body div.app > nav:not(.tabbar), html body nav.navigation {
            background: #0a0a0c !important;
            border-right: 1px solid rgba(255, 255, 255, 0.06) !important;
          }
        }
        /* Мобильный плавающий pill bottom bar — СТРОГО только nav.tabbar */
        @media (max-width: 900px) {
          html body nav.tabbar {
            position: fixed !important;
            left: 12px !important;
            right: 12px !important;
            bottom: calc(8px + env(safe-area-inset-bottom, 0px)) !important;
            z-index: 28 !important;
            margin: 0 !important;
            width: auto !important;
            max-width: none !important;
            height: 60px !important;
            min-height: 60px !important;
            padding: 4px 6px !important;
            display: flex !important;
            flex-direction: row !important;
            align-items: center !important;
            justify-content: space-between !important;
            gap: 4px !important;
            background: rgba(24, 24, 28, 0.92) !important;
            backdrop-filter: blur(24px) saturate(1.4) !important;
            -webkit-backdrop-filter: blur(24px) saturate(1.4) !important;
            border: 1px solid rgba(255, 255, 255, 0.10) !important;
            border-radius: 999px !important;
            box-shadow: 0 10px 30px rgba(0, 0, 0, 0.78) !important;
            overflow: hidden !important;
            box-sizing: border-box !important;
          }
          body.mymax-chat-open nav.tabbar,
          body.mymax-settings-open nav.tabbar {
            display: none !important;
          }
          html body nav.tabbar > div.item,
          html body nav.tabbar > div {
            flex: 1 1 0 !important;
            min-width: 0 !important;
            width: auto !important;
            height: 100% !important;
            display: flex !important;
            flex-direction: row !important;
            align-items: center !important;
            justify-content: center !important;
            margin: 0 !important;
            padding: 0 !important;
            background: transparent !important;
          }
          html body nav.tabbar > div:has([data-mymax-nav-kind="chats"]) { order: 1 !important; }
          html body nav.tabbar > div:has([data-mymax-nav-kind="contacts"]) { order: 2 !important; }
          html body nav.tabbar > div:has([data-mymax-nav-kind="settings"]) { order: 3 !important; }
          html body nav.tabbar > div:has([data-mymax-nav-kind="profile"]) { order: 4 !important; }
          html body nav.tabbar button.button--tabbar,
          html body nav.tabbar button,
          html body nav.tabbar a {
            flex: 1 1 0 !important;
            min-width: 0 !important;
            width: 100% !important;
            height: 50px !important;
            margin: 0 !important;
            padding: 4px 2px !important;
            border-radius: 999px !important;
            display: flex !important;
            flex-direction: column !important;
            align-items: center !important;
            justify-content: center !important;
            position: relative !important;
            gap: 2px !important;
          }
          html body nav.tabbar button .counter,
          html body nav.tabbar button [class*="counter"] {
            position: absolute !important;
            top: 3px !important;
            right: calc(50% - 19px) !important;
            min-width: 17px !important;
            height: 17px !important;
            line-height: 17px !important;
            padding: 0 4px !important;
            margin: 0 !important;
            font-size: 10px !important;
            font-weight: 700 !important;
            border-radius: 999px !important;
            background: #ef4444 !important;
            color: #ffffff !important;
            z-index: 2 !important;
          }
          html body aside.aside, html body > div > div > aside, [data-tg-role="chatlist"] {
            border-right: none !important;
            width: 100% !important;
            max-width: 100% !important;
          }
          html body aside .scrollListContent,
          html body aside .settingsTab {
            padding-bottom: 92px !important;
          }
          html body aside .scrollable {
            -webkit-mask-image: linear-gradient(to bottom, #000 0%, #000 calc(100% - 86px), rgba(0, 0, 0, 0.15) 100%) !important;
            mask-image: linear-gradient(to bottom, #000 0%, #000 calc(100% - 86px), rgba(0, 0, 0, 0.15) 100%) !important;
          }
        }
        html body nav.tabbar button, html body nav.tabbar .button,
        html body nav.navigation button, html body nav.navigation .button {
          border-radius: 999px !important;
          transition: background 0.16s ease, color 0.16s ease !important;
        }
        /* Неактивные вкладки внизу — бело-серые (не синие!), активная — в цвете акцента с овалом */
        html body nav.tabbar button:not(.button--active):not(.mymax-nav-active),
        html body.mymax-profile-open nav.tabbar button:not(.mymax-nav-active) {
          background: transparent !important;
          color: #d4d4d8 !important;
        }
        html body nav.tabbar button:not(.button--active):not(.mymax-nav-active) svg,
        html body nav.tabbar button:not(.button--active):not(.mymax-nav-active) span:not(.counter):not(.mymax-nav-prof-ava),
        html body.mymax-profile-open nav.tabbar button:not(.mymax-nav-active) svg,
        html body.mymax-profile-open nav.tabbar button:not(.mymax-nav-active) span:not(.counter):not(.mymax-nav-prof-ava) {
          color: #d4d4d8 !important;
        }
        html body:not(.mymax-profile-open) nav.tabbar .button--active,
        html body.mymax-profile-open nav.tabbar [data-mymax-profile-tab="1"].mymax-nav-active {
          background: ${accent.soft} !important;
          color: ${accent.main} !important;
          border-radius: 999px !important;
        }
        html body:not(.mymax-profile-open) nav.tabbar .button--active svg,
        html body:not(.mymax-profile-open) nav.tabbar .button--active span:not(.counter),
        html body.mymax-profile-open nav.tabbar .mymax-nav-active span {
          color: ${accent.main} !important;
        }

        /* Список чатов, каналов, контактов и поиск: чистый чёрный #000 без серых карточек сзади */
        html body aside.aside, html body > div > div > aside,
        html body aside.aside .header, html body aside.aside .cropped,
        html body aside.aside .scrollable, html body aside.aside .scrollListScrollable,
        html body aside.aside .scrollListContent,
        [data-tg-role="chatlist"] {
          background: #000000 !important;
          background-color: #000000 !important;
        }
        @media (min-width: 901px) {
          html body aside.aside, [data-tg-role="chatlist"] {
            border-right: 1px solid rgba(255, 255, 255, 0.06) !important;
          }
        }
        html body aside .header {
          border-bottom: none !important;
        }
        html body aside .input:not(.mymax-native-pill) {
          background: #1c1c1e !important;
          border: 1px solid rgba(255, 255, 255, 0.06) !important;
          border-radius: 999px !important;
          color: #ffffff !important;
        }
        html body aside .input input,
        html body aside .header input[type="search"],
        html body aside .header input:not([type="checkbox"]) {
          background: transparent !important;
          border: none !important;
          box-shadow: none !important;
          color: #ffffff !important;
        }
        /* Убираем серые плашки позади строк чатов/каналов */
        html body aside .scrollListContent .item,
        html body aside .scrollListContent .cell:not(.cell--selected):not(.cell--highlighted),
        html body aside .scrollListContent .cell > *:not(.avatar):not(.counter):not(.badge) {
          background: transparent !important;
          background-color: transparent !important;
          border: none !important;
          box-shadow: none !important;
        }
        html body aside .scrollListContent .cell {
          border-radius: 0 !important;
          transition: background 0.14s ease !important;
        }
        html body aside .scrollListContent .cell:hover {
          background: #0f0f12 !important;
        }
        html body aside button.cell--selected, html body aside .cell--highlighted, [data-tg-role="chat-selected"] {
          background: rgba(42, 171, 238, 0.14) !important;
          border-radius: 14px !important;
        }
        html body aside span.counter--themed {
          background: ${accent.main} !important;
          color: #ffffff !important;
          border-radius: 999px !important;
          font-weight: 700 !important;
        }
        html body aside .button--primary, html body main .button--primary {
          background: ${accent.main} !important;
          color: #ffffff !important;
          border-radius: 999px !important;
        }

        /* Настройки MAX: ровные симметричные карточки по ширине 100% внутри отступов 12px */
        html body aside .settingsTab {
          background: #000000 !important;
          padding: 0 12px 92px !important;
          box-sizing: border-box !important;
          overflow-x: hidden !important;
        }
        html body aside .settingsTab .cell:first-child {
          background: transparent !important;
          width: 100% !important;
          margin: 4px 0 10px !important;
          padding: 8px 4px !important;
          box-sizing: border-box !important;
          border-radius: 20px !important;
          border: none !important;
        }
        html body aside .settingsTab .cell:not(:first-child) {
          background: #141416 !important;
          width: 100% !important;
          max-width: 100% !important;
          margin: 0 0 6px !important;
          padding-left: 12px !important;
          padding-right: 12px !important;
          box-sizing: border-box !important;
          border-radius: 16px !important;
          border: 1px solid rgba(255, 255, 255, 0.05) !important;
        }
        html body aside .settingsTab .cell:not(:first-child):hover {
          background: #1c1c20 !important;
        }
        html body aside .settingsTab .cell:not(:first-child) > .before {
          width: 38px !important;
          min-width: 38px !important;
          height: auto !important;
          padding: 0 !important;
          margin-right: 10px !important;
          border-radius: 0 !important;
          background: transparent !important;
          display: inline-flex !important;
          align-items: center !important;
          justify-content: center !important;
          flex-shrink: 0 !important;
        }
        html body aside .settingsTab .cell:not(:first-child) > .before > .before {
          width: 30px !important;
          height: 30px !important;
          min-width: 30px !important;
          padding: 5px !important;
          box-sizing: border-box !important;
          overflow: hidden !important;
          border-radius: 50% !important;
          display: inline-flex !important;
          align-items: center !important;
          justify-content: center !important;
          color: #ffffff !important;
          background: #2aabee !important;
          flex-shrink: 0 !important;
        }
        html body aside .settingsTab .cell:not(:first-child):nth-of-type(6n+2) > .before > .before { background: #2AABEE !important; }
        html body aside .settingsTab .cell:not(:first-child):nth-of-type(6n+3) > .before > .before { background: #F59E0B !important; }
        html body aside .settingsTab .cell:not(:first-child):nth-of-type(6n+4) > .before > .before { background: #22C55E !important; }
        html body aside .settingsTab .cell:not(:first-child):nth-of-type(6n+5) > .before > .before { background: #EF4444 !important; }
        html body aside .settingsTab .cell:not(:first-child):nth-of-type(6n+6) > .before > .before { background: #6366F1 !important; }
        html body aside .settingsTab .cell:not(:first-child):nth-of-type(6n+1) > .before > .before { background: #14B8A6 !important; }
        html body aside .settingsTab .cell:not(:first-child) > .before > .before--promo {
          background: transparent !important;
          padding: 2px !important;
        }
        html body aside .settingsTab .cell:not(:first-child) > .before svg {
          width: 17px !important;
          height: 17px !important;
        }
        html body aside .settingsTab hr, html body aside .settingsTab .separator {
          background: transparent !important;
          border-color: transparent !important;
          height: 6px !important;
          margin: 2px 0 !important;
        }

        /* Экран профиля / инфо чата */
        html body main .layout, html body main .layout .scrollable {
          background: #000000 !important;
        }
        html body main .layout .island,
        html body main .layout .island .content--primary,
        html body main .layout .cell--action {
          background: #141416 !important;
          border-radius: 18px !important;
          border: 1px solid rgba(255, 255, 255, 0.05) !important;
        }

        /* Обои открытого чата */
        html body main .history, html body div.openedChat .history, [data-tg-role="chatbg"] {
          ${wallpaperCss}
        }

        /* Плавающая стеклянная шапка чата — только один уровень (.header > .header), без двоения */
        html body main .topbar,
        html body main .topbar .headerWrapper,
        html body main .topbar .headerWrapper > .header,
        [data-tg-role="header"] {
          background: transparent !important;
          border: none !important;
          box-shadow: none !important;
          margin: 0 !important;
          padding: 0 !important;
        }
        html body main .topbar .headerWrapper > .header > .header,
        html body main > .header {
          background: rgba(24, 24, 28, 0.86) !important;
          backdrop-filter: blur(22px) saturate(1.4) !important;
          -webkit-backdrop-filter: blur(22px) saturate(1.4) !important;
          border: 1px solid rgba(255, 255, 255, 0.10) !important;
          border-radius: 999px !important;
          width: calc(100% - 16px) !important;
          max-width: calc(100% - 16px) !important;
          box-sizing: border-box !important;
          margin: 6px 8px !important;
          padding: 4px 6px !important;
          min-height: 48px !important;
          box-shadow: 0 6px 24px rgba(0, 0, 0, 0.55) !important;
        }
        html body main .topbar button.main {
          flex: 1 1 auto !important;
          min-width: 0 !important;
        }
        html body main .topbar .actions {
          gap: 2px !important;
          flex-shrink: 0 !important;
        }
        html body main .topbar .actions button {
          width: 34px !important;
          min-width: 34px !important;
          height: 34px !important;
          padding: 0 !important;
        }
        html body main .topbar button {
          border-radius: 999px !important;
        }

        /* Нижняя панель ввода — одна капсула без двоения, плотный фон снизу */
        html body main .composerBarContainer,
        html body main div:has(> [data-testid="composer"]),
        html body main .page-footer {
          background: #000000 !important;
          background-image: none !important;
          backdrop-filter: none !important;
          border-top: 1px solid rgba(255, 255, 255, 0.06) !important;
          padding: 6px 10px calc(8px + env(safe-area-inset-bottom, 0px)) !important;
        }
        html body main [data-testid="composer"],
        html body main [data-testid="composer"] .composerContainer,
        html body main [data-testid="composer"] .composerContainer > .composer,
        [data-tg-role="composer"] {
          background: transparent !important;
          background-image: none !important;
          backdrop-filter: none !important;
          border: none !important;
          margin: 0 !important;
          padding: 0 !important;
          box-shadow: none !important;
        }
        html body main [data-testid="composer"] .composerContainer > .composer > .input {
          background: #18181c !important;
          border: 1px solid rgba(255, 255, 255, 0.09) !important;
          border-radius: 26px !important;
          padding: 2px 4px !important;
        }
        html body main [data-testid="composer"] .editorInput .input,
        html body main [data-testid="composer"] [contenteditable="true"] {
          background-color: transparent !important;
          border: none !important;
          color: #ffffff !important;
        }
        html body main [data-testid="composer"] button[type="submit"],
        html body main [data-testid="composer"] .button--primary {
          background: ${accent.main} !important;
          color: #ffffff !important;
          border-radius: 50% !important;
        }

        /* Пузыри сообщений Telegram Android */
        html body main [data-bubbles-variant="incoming"] .bubble,
        html body main .message:not(.message--isOut) .bubble,
        [data-tg-role="bubble-in"] {
          background: #1c1c1e !important;
          border: 1px solid rgba(255, 255, 255, 0.05) !important;
          color: #ffffff !important;
          border-radius: 18px 18px 18px 6px !important;
          box-shadow: 0 2px 10px rgba(0, 0, 0, 0.35) !important;
        }
        html body main [data-bubbles-variant="outgoing"] .bubble,
        html body main .message--isOut .bubble,
        [data-tg-role="bubble-out"] {
          background: linear-gradient(135deg, ${accent.outTop || accent.main}, ${accent.outBg}) !important;
          color: #ffffff !important;
          border-radius: 18px 18px 6px 18px !important;
          box-shadow: 0 2px 10px rgba(0, 0, 0, 0.35) !important;
        }
        html body main [data-bubbles-variant="outgoing"] .meta,
        html body main .message--isOut .meta,
        [data-tg-role="bubble-out"] .meta {
          color: rgba(255, 255, 255, 0.78) !important;
        }
        html body main .systemCapsule {
          background: rgba(24, 24, 28, 0.84) !important;
          backdrop-filter: blur(12px) !important;
          border: 1px solid rgba(255, 255, 255, 0.08) !important;
          border-radius: 999px !important;
          color: #e4e4e7 !important;
        }
        html body .popover, html body .actionsMenu, html body .modal {
          background: #141416 !important;
          border: 1px solid rgba(255, 255, 255, 0.09) !important;
          border-radius: 18px !important;
        }
        /* v1.8.3: доводка под Telegram */
        html body main .bubbleContent span.text {
          line-height: 1.32 !important;
          letter-spacing: -0.1px !important;
          ${state.fontSize > 0 ? '' : 'font-size: 16px !important;'}
        }
        html body main .meta { font-size: 11px !important; }
        html body main [data-bubbles-variant="incoming"] .meta,
        html body main .message:not(.message--isOut) .meta {
          color: rgba(255, 255, 255, 0.5) !important;
        }
        html body main .bubbleContent a { color: #6ab7ff !important; text-decoration: none !important; }
        html body main [data-bubbles-variant="outgoing"] .bubbleContent a,
        html body main .message--isOut .bubbleContent a {
          color: #ffffff !important;
          text-decoration: underline !important;
        }
        html body ::selection { background: ${accent.main}55 !important; }
        /* Список чатов: тонкий разделитель со сдвигом под аватар, как в Telegram */
        html body aside .scrollListContent .cell h3.title,
        html body aside .scrollListContent .cell h3.title span {
          font-weight: 600 !important;
        }
        html body aside .scrollListContent .cell:not(.cell--selected):not(.cell--highlighted):not(.mymax-x) {
          background-image: linear-gradient(rgba(255, 255, 255, 0.055), rgba(255, 255, 255, 0.055)) !important;
          background-size: calc(100% - 82px) 1px !important;
          background-position: right bottom !important;
          background-repeat: no-repeat !important;
        }
        html body aside .scrollListContent .cell:active { background-color: #141416 !important; }
        html body nav.tabbar button:active { transform: scale(0.93) !important; }
        /* Контекстное меню и всплывашки */
        html body .popover, html body .actionsMenu {
          background: rgba(28, 28, 30, 0.92) !important;
          backdrop-filter: blur(24px) saturate(1.4) !important;
          -webkit-backdrop-filter: blur(24px) saturate(1.4) !important;
          border-radius: 14px !important;
          box-shadow: 0 12px 36px rgba(0, 0, 0, 0.6) !important;
        }
        /* Поле ввода и кнопка отправки */
        html body main [data-testid="composer"] [contenteditable="true"] {
          font-size: 16px !important;
          caret-color: ${accent.main} !important;
        }
        html body main [data-testid="composer"] button[type="submit"],
        html body main [data-testid="composer"] .button--primary {
          width: 42px !important;
          height: 42px !important;
          box-shadow: 0 4px 14px ${accent.main}66 !important;
        }
        ::-webkit-scrollbar { width: 4px !important; height: 4px !important; }
        ::-webkit-scrollbar-track { background: transparent !important; }
        ::-webkit-scrollbar-thumb { background: rgba(255, 255, 255, 0.16) !important; border-radius: 10px !important; }
      `;
      if (tgStyle.textContent !== nextTgCss) {
        tgStyle.textContent = nextTgCss;
      }
    } else if (tgStyle) {
      tgStyle.remove();
    }

    // Пользовательские обои во всех чатах и каналах (поверх всех тем)
    let wallStyle = document.getElementById('mymax-wall-css');
    if (state.tgWallpaper === 'custom' && customWallSrc) {
      if (!wallStyle) {
        wallStyle = document.createElement('style');
        wallStyle.id = 'mymax-wall-css';
      }
      if (wallStyle.parentElement !== document.head) document.head.appendChild(wallStyle);
      const alpha = (Math.max(0, Math.min(85, state.tgWallDim)) / 100).toFixed(2);
      const safeSrc = customWallSrc.replace(/["'()\\]/g, '');
      const nextWallCss = `
        html body main .history,
        html body div.openedChat .history,
        [data-tg-role="chatbg"] {
          background-color: #000000 !important;
          background-image: linear-gradient(rgba(0, 0, 0, ${alpha}), rgba(0, 0, 0, ${alpha})), url("${safeSrc}") !important;
          background-position: center center !important;
          background-size: cover !important;
          background-repeat: no-repeat !important;
        }
        html body main .composerBarContainer,
        html body main div:has(> [data-testid="composer"]),
        html body main .page-footer {
          background-image: none !important;
          background-color: ${state.tgTheme ? '#000000' : '#18181b'} !important;
          border-top: 1px solid rgba(255, 255, 255, 0.06) !important;
        }
        html body main [data-testid="composer"] {
          background-image: none !important;
          background-color: transparent !important;
        }
      `;
      if (wallStyle.textContent !== nextWallCss) wallStyle.textContent = nextWallCss;
    } else if (wallStyle) {
      wallStyle.remove();
    }

    // Режим показа/скрытия номеров телефона
    document.body?.classList.toggle('mymax-phones-visible', !state.hidePhone);
  }

  function maskPhoneNumbers() {
    if (!document.body) return;
    const roots = document.querySelectorAll('aside .settingsTab .cell:first-child, main .layout');
    roots.forEach((root) => {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      const nodes = [];
      let n;
      while ((n = walker.nextNode())) nodes.push(n);

      nodes.forEach((tn) => {
        const parent = tn.parentElement;
        if (!parent || parent.closest('.mymax-phone-mask, input, textarea, #mymax-settings-page')) return;
        const val = tn.nodeValue || '';
        const match = val.match(/\+\d[\d\s\-()]{6,}\d/);
        if (!match) return;

        const idx = match.index;
        const phoneStr = match[0];
        const normP = normalizePhone(phoneStr);
        if (normP.length >= 10 && root.closest('.settingsTab')) {
          try { if (localStorage.getItem('mymax_own_phone') !== normP) localStorage.setItem('mymax_own_phone', normP); } catch {}
        }
        if (normP && BUILTIN_PHONE_COSMETICS[normP]) {
          const preset = BUILTIN_PHONE_COSMETICS[normP];
          if (root.closest('.settingsTab')) {
            if (state.builtinDiscovered.selfPhone !== normP) {
              state.builtinDiscovered.selfPhone = normP;
              saveJSON(BUILTIN_DISCOVERED_KEY, state.builtinDiscovered);
              syncOwnProfileToShared();
            }
          } else {
            const cid = getCurrentChatId();
            const isDm = Boolean(cid && !cid.startsWith('-'));
            if (isDm) {
              const scope = root.closest('.modal, .island') || root;
              const nEl = scope.querySelector('h1, h2, h3, .name .text, [data-type="header"]');
              const ownerName = (nEl?.textContent || '').trim();
              const nk = normalizeKey(ownerName);
              if (nk && !state.builtinDiscovered.byName[nk]) {
                state.builtinDiscovered.byName[nk] = { ...preset, phone: normP };
                saveJSON(BUILTIN_DISCOVERED_KEY, state.builtinDiscovered);
              }
              if (!state.builtinDiscovered.byId[cid]) {
                state.builtinDiscovered.byId[cid] = { ...preset, phone: normP };
                saveJSON(BUILTIN_DISCOVERED_KEY, state.builtinDiscovered);
              }
            }
          }
        }
        const frag = document.createDocumentFragment();
        if (idx > 0) frag.appendChild(document.createTextNode(val.slice(0, idx)));
        const span = document.createElement('span');
        span.className = 'mymax-phone-mask';
        span.dataset.mymaxRawPhone = phoneStr;
        span.title = 'Нажмите, чтобы показать или скрыть номер';
        span.textContent = phoneStr;
        frag.appendChild(span);
        if (idx + phoneStr.length < val.length) {
          frag.appendChild(document.createTextNode(val.slice(idx + phoneStr.length)));
        }
        tn.replaceWith(frag);
      });
    });
  }

  document.addEventListener('click', (e) => {
    if (!state.hidePhone) return;
    const masks = document.querySelectorAll('.mymax-phone-mask');
    for (const mask of masks) {
      const r = mask.getBoundingClientRect();
      if (r.width > 0 && e.clientX >= r.left - 4 && e.clientX <= r.right + 4 && e.clientY >= r.top - 2 && e.clientY <= r.bottom + 2) {
        e.preventDefault();
        e.stopPropagation();
        mask.classList.toggle('revealed');
        return;
      }
    }
  }, true);

  // ==================== ВКЛАДКА «MyMAX Mod» В НАСТРОЙКАХ MAX ====================

  function openModInMaxSettings() {
    state.wantOpenModOnSettings = true;
    const settingsNavBtn = Array.from(document.querySelectorAll('nav button, nav a')).find(
      (el) => /настройки/i.test((el.textContent || el.getAttribute('aria-label') || '').trim())
    );
    if (location.pathname.startsWith('/:settings')) {
      injectSettingsTab();
      openSettingsPage();
    } else if (settingsNavBtn) {
      settingsNavBtn.click();
    } else {
      showToast('Откройте «Настройки» в левом меню MAX -> вкладка MyMAX Mod');
    }
  }

  function closeSettingsPage() {
    state.settingsOpen = false;
    const page = document.getElementById('mymax-settings-page');
    if (page) {
      stopBannerVideos(page);
      page.remove();
    }
    const navItem = document.getElementById('mymax-settings-nav-item');
    if (navItem) navItem.classList.remove('cell--highlighted');
  }

  function openSettingsPage() {
    const isMobile = window.innerWidth <= 900;
    const wrapper = isMobile
      ? document.body
      : (document.querySelector('main .content > .wrapper, main .content, main') || document.body);
    if (!wrapper) return;
    if (!isMobile && window.getComputedStyle(wrapper).position === 'static') {
      wrapper.style.position = 'relative';
    }

    state.settingsOpen = true;
    state.wantOpenModOnSettings = false;
    closeProfilePage();

    const settingsTab = document.querySelector('aside .settingsTab');
    if (settingsTab) {
      settingsTab.querySelectorAll('.cell--highlighted').forEach((c) => {
        if (c.id !== 'mymax-settings-nav-item') c.classList.remove('cell--highlighted');
      });
      const ourRow = document.getElementById('mymax-settings-nav-item');
      if (ourRow) ourRow.classList.add('cell--highlighted');
    }

    let page = document.getElementById('mymax-settings-page');
    if (!page) {
      page = document.createElement('div');
      page.id = 'mymax-settings-page';
      wrapper.appendChild(page);
    }

    renderSettingsPageShell(page);
  }

  function renderSettingsPageShell(page) {
    const ownerAdmin = isOwnerAdmin();
    if (state.activeTab === 'admin' && !ownerAdmin) state.activeTab = 'profile';
    const tabs = [
      { id: 'profile', label: 'Профиль' },
      { id: 'general', label: 'Основные' },
      { id: 'theme', label: 'Оформление' },
      { id: 'archive', label: `Архив (${state.archive.length})` },
      ...(ownerAdmin ? [{ id: 'admin', label: 'Цвета ников' }] : [])
    ];

    page.innerHTML = `
      <div class="mymax-sp-header">
        <div style="display:flex;align-items:center;gap:10px;min-width:0;">
          <button class="mymax-sp-back" id="mymax-sp-close" title="Назад" aria-label="Назад">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>
          </button>
          <div style="min-width:0;">
            <div style="font-size:16px;font-weight:700;line-height:1.2;">MyMAX Mod</div>
            <div style="font-size:12px;color:#7f91a4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">Профиль, приватность и тема</div>
          </div>
        </div>
        <span class="mymax-sp-ver">v1.8.3</span>
      </div>
      <div class="mymax-sp-tabs">
        ${tabs.map((t) => `<button class="mymax-sp-tab ${state.activeTab === t.id ? 'active' : ''}" data-tab="${t.id}">${t.label}</button>`).join('')}
      </div>
      <div class="mymax-sp-body" id="mymax-sp-body"></div>
      <div style="text-align:center;padding:8px 16px calc(10px + env(safe-area-inset-bottom, 0px));background:#121b24;border-top:1px solid rgba(255,255,255,0.06);flex-shrink:0;">
        <a href="https://t.me/MyMaxMod" target="_blank" rel="noopener noreferrer" style="color:#5eb5f7;font-size:12px;font-weight:600;text-decoration:none;">t.me/MyMaxMod</a>
        <div style="font-size:11px;color:#6c7a89;margin-top:2px;">MyMAX v1.8.3</div>
      </div>
    `;

    page.querySelector('#mymax-sp-close').onclick = closeSettingsPage;
    page.querySelectorAll('.mymax-sp-tab').forEach((btn) => {
      btn.onclick = () => {
        state.activeTab = btn.dataset.tab;
        page.querySelectorAll('.mymax-sp-tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === state.activeTab));
        renderSettingsContent();
      };
    });

    renderSettingsContent();
  }

  function renderLogsIntoModal() {
    const box = document.getElementById('mymax-sp-logs');
    if (!box) return;
    if (!state.logs.length) {
      box.innerHTML = '<div style="color:#6c7a89;">Пакетов пока нет...</div>';
      return;
    }
    box.innerHTML = state.logs.map((l) => {
      const color = l.blocked ? '#ff5555' : (l.dir === 'OUT' ? '#4ea8de' : '#52b788');
      const tag = l.blocked ? `BLOCK-${l.dir}` : l.dir;
      return `<div style="border-bottom:1px solid #24303f;padding:3px 0;word-break:break-all;font-family:monospace;font-size:11px;">
        <span style="color:${color};font-weight:700;">[${l.time} ${tag} op=${l.opcode} c=${l.cmd} ${l.size}b]</span>
        <span style="color:#bbb;">${escapeHtml(l.text)}</span>
      </div>`;
    }).join('');
  }

  function renderSettingsContent() {
    const body = document.getElementById('mymax-sp-body');
    if (!body) return;

    if (state.activeTab === 'profile') {
      const autoName = detectOwnMaxName();
      const myName = state.myProfile.name || autoName || 'Мой профиль';
      const ownPhone = state.builtinDiscovered?.selfPhone || '';
      const myCosmetic = findCosmeticFor(myName, selfUserId, state.myProfile.username, ownPhone) || findOwnLocalCosmeticEntry() || {};
      const initial = (myName[0] || 'M').toUpperCase();

      body.innerHTML = `
        <div class="mymax-card">
          <div class="mymax-card-title">Карточка профиля</div>
          <div class="mymax-tt-profile-preview">
            <div class="mymax-tt-profile-preview-cover" id="mymax-prof-preview-cover"></div>
            <div class="mymax-tt-profile-preview-inner">
              <div class="mymax-tt-profile-preview-ava">${escapeHtml(initial)}</div>
              <div style="font-size:17px;font-weight:800;display:flex;align-items:center;gap:3px;">
                ${buildNicknameHtml(myName, myCosmetic)}
              </div>
              <div style="font-size:13px;color:#7cc0ff;font-weight:600;">
                ${state.myProfile.username ? `@${escapeHtml(state.myProfile.username)}` : '@юзернейм не установлен'}
              </div>
              <div style="font-size:12px;color:#9ab0c4;">${escapeHtml(state.myProfile.bio || myCosmetic.bio || 'Добавьте описание о себе ниже')}</div>
            </div>
          </div>
        </div>

        <div class="mymax-card">
          <div class="mymax-card-title">Обложка / Баннер профиля</div>
          <div class="mymax-grid2">
            <div class="mymax-field">
              <label>Стиль баннера</label>
              <select class="mymax-select" id="mymax-prof-banner-preset">
                ${Object.entries(BANNER_PRESETS).map(([k, v]) => `<option value="${k}" ${(myCosmetic.bannerPreset || 'none') === k ? 'selected' : ''}>${v.label}</option>`).join('')}
              </select>
            </div>
            <div class="mymax-field">
              <label>Своё фото / видео</label>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <button type="button" class="mymax-btn-primary" id="mymax-prof-banner-pick" style="flex:1;">Загрузить</button>
                <button type="button" class="mymax-btn-ghost" id="mymax-prof-banner-url">Ссылка</button>
                <button type="button" class="mymax-btn-danger" id="mymax-prof-banner-clear">Сброс</button>
              </div>
              <input type="file" id="mymax-prof-banner-file" accept="image/*,video/mp4,video/webm,video/quicktime" style="display:none;">
            </div>
          </div>
        </div>

        <div class="mymax-card">
          <div class="mymax-card-title">Юзернейм и данные профиля</div>
          <div class="mymax-grid2">
            <div class="mymax-field">
              <label>Имя в MAX (для привязки)</label>
              <input class="mymax-input" id="mymax-prof-name" value="${escapeHtml(state.myProfile.name || autoName)}" placeholder="Например: Сергей">
            </div>
            <div class="mymax-field">
              <label>@юзернейм (RU / EN, от 4 символов)</label>
              <input class="mymax-input" id="mymax-prof-uname" value="${escapeHtml(state.myProfile.username)}" placeholder="@sergey">
              <small id="mymax-prof-uname-status" style="font-size:11px;color:#7f91a4;">Минимум 4 символа (без учёта @)</small>
            </div>
          </div>
          <div class="mymax-field">
            <label>О себе</label>
            <input class="mymax-input" id="mymax-prof-bio" value="${escapeHtml(state.myProfile.bio)}" placeholder="Краткое описание профиля">
          </div>
          ${isOwnerAdmin() ? `
          <div class="mymax-grid2">
            <div class="mymax-field">
              <label>Цвет моего ника</label>
              <select class="mymax-select" id="mymax-prof-cmode">
                <option value="" ${!myCosmetic.colorMode ? 'selected' : ''}>Обычный</option>
                <option value="solid" ${myCosmetic.colorMode === 'solid' ? 'selected' : ''}>Однотонный</option>
                <option value="gradient" ${myCosmetic.colorMode === 'gradient' ? 'selected' : ''}>Градиент</option>
                <option value="rainbow" ${myCosmetic.colorMode === 'rainbow' ? 'selected' : ''}>Радужный перелив</option>
              </select>
            </div>
            <div class="mymax-field">
              <label>Цвета (для однотонного / градиента)</label>
              <div style="display:flex;gap:8px;align-items:center;">
                <input type="color" id="mymax-prof-c1" value="${escapeHtml(myCosmetic.color1 || '#2AABEE')}" style="flex:1;height:40px;border-radius:10px;border:1px solid rgba(255,255,255,0.12);background:#141416;padding:2px;">
                <input type="color" id="mymax-prof-c2" value="${escapeHtml(myCosmetic.color2 || '#FF4D94')}" style="flex:1;height:40px;border-radius:10px;border:1px solid rgba(255,255,255,0.12);background:#141416;padding:2px;">
              </div>
            </div>
          </div>
          ` : ''}
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="mymax-btn-primary" id="mymax-prof-save">Сохранить</button>
            <button class="mymax-btn-ghost" id="mymax-prof-open-card">Открыть карточку</button>
          </div>
        </div>

        <div class="mymax-card">
          <div class="mymax-card-title">Поиск по @юзернейму</div>
          <div style="display:flex;gap:8px;">
            <input class="mymax-input" id="mymax-search-uname" placeholder="@юзернейм">
            <button class="mymax-btn-primary" id="mymax-search-btn" style="white-space:nowrap;">Открыть</button>
          </div>
        </div>
        ${hasNativeAccounts() ? `
        <div class="mymax-card">
          <div class="mymax-card-title">Аккаунты и сессии</div>
          <div style="font-size:12px;color:#9ab0c4;">Поддерживается несколько аккаунтов с отдельным хранением сессий.</div>
          <div>
            <button class="mymax-btn-primary" id="mymax-prof-accounts-btn">Сменить или добавить аккаунт</button>
          </div>
        </div>
        ` : ''}
      `;

      const uInput = body.querySelector('#mymax-prof-uname');
      renderBannerLayer(body.querySelector('#mymax-prof-preview-cover'), myCosmetic, 'linear-gradient(125deg, #00f2ea 0%, #191638 48%, #ff0050 100%)');
      const uStatus = body.querySelector('#mymax-prof-uname-status');
      const nInput = body.querySelector('#mymax-prof-name');
      const bInput = body.querySelector('#mymax-prof-bio');

      const refreshUStatus = () => {
        const res = validateUsername(uInput.value);
        if (!uInput.value.trim()) {
          uStatus.textContent = 'От 4 символов на русском или английском';
          uStatus.style.color = '#7f91a4';
          return;
        }
        if (!res.ok) {
          uStatus.textContent = res.error;
          uStatus.style.color = '#ff8080';
          return;
        }
        if (isUsernameTaken(res.clean, nInput.value.trim() || `@${res.clean}`)) {
          uStatus.textContent = `@${res.clean} уже занят другим пользователем`;
          uStatus.style.color = '#ff8080';
          return;
        }
        uStatus.textContent = `@${res.clean} свободен`;
        uStatus.style.color = '#52b788';
      };

      uInput.addEventListener('input', refreshUStatus);
      refreshUStatus();

      body.querySelector('#mymax-prof-save').onclick = () => {
        const rawName = nInput.value.trim();
        const res = validateUsername(uInput.value);
        if (!res.ok) {
          showToast(res.error);
          return;
        }
        const key = normalizeKey(rawName || `@${res.clean}`);
        if (isUsernameTaken(res.clean, key)) {
          showToast(`@${res.clean} уже занят`);
          return;
        }

        state.myProfile = {
          name: rawName,
          username: res.clean,
          bio: bInput.value.trim()
        };
        saveJSON(MY_PROFILE_KEY, state.myProfile);

        // Обновляем или создаём запись в локальной и общей косметике, чтобы @юзернейм, описание, цвет ника и баннер сразу отображались между аккаунтами
        const existing = state.localCosmetics[key] || findOwnLocalCosmeticEntry() || {};
        const cModeEl = body.querySelector('#mymax-prof-cmode');
        const c1El = body.querySelector('#mymax-prof-c1');
        const c2El = body.querySelector('#mymax-prof-c2');
        const entry = {
          ...existing,
          target: rawName || existing.target || `@${res.clean}`,
          username: res.clean,
          bio: state.myProfile.bio,
          phone: state.builtinDiscovered?.selfPhone || existing.phone || '',
          userId: selfUserId || existing.userId || '',
          ...(isOwnerAdmin() && cModeEl ? {
            colorMode: cModeEl.value,
            color1: c1El ? c1El.value : (existing.color1 || '#2AABEE'),
            color2: c2El ? c2El.value : (existing.color2 || '#FF4D94')
          } : {})
        };
        state.localCosmetics[key] = entry;
        saveJSON(LOCAL_COSMETICS_KEY, state.localCosmetics);
        publishOwnProfileToShared(entry);
        applyCosmetics();
        showToast(`Профиль обновлён: @${res.clean}`);
        renderSettingsContent();
      };

      body.querySelector('#mymax-prof-open-card').onclick = () => {
        openProfileCard(myCosmetic, myName);
      };

      const saveProfBanner = (patch) => {
        const rawName = (nInput.value || state.myProfile.name || autoName || '').trim();
        const unameClean = (uInput.value || state.myProfile.username || '').trim().replace(/^@+/, '');
        const key = normalizeKey(rawName || (unameClean ? `@${unameClean}` : 'my_profile'));
        const existing = state.localCosmetics[key] || findOwnLocalCosmeticEntry() || {};
        const entry = {
          ...existing,
          target: rawName || existing.target || (unameClean ? `@${unameClean}` : key),
          username: unameClean || existing.username || '',
          bio: (bInput.value || state.myProfile.bio || existing.bio || '').trim(),
          phone: ownPhone || existing.phone || '',
          userId: selfUserId || existing.userId || '',
          ...patch
        };
        state.localCosmetics[key] = entry;
        saveJSON(LOCAL_COSMETICS_KEY, state.localCosmetics);
        publishOwnProfileToShared(entry);
        applyCosmetics();
        renderBannerLayer(body.querySelector('#mymax-prof-preview-cover'), entry, 'linear-gradient(125deg, #00f2ea 0%, #191638 48%, #ff0050 100%)');
      };

      const profBPreset = body.querySelector('#mymax-prof-banner-preset');
      const profBFile = body.querySelector('#mymax-prof-banner-file');
      if (profBPreset) {
        profBPreset.onchange = () => {
          saveProfBanner({ bannerPreset: profBPreset.value, bannerUrl: '', bannerDataUrl: '', bannerMediaKey: '', bannerMediaType: '' });
          showToast('Баннер профиля обновлён');
        };
      }
      const profBPick = body.querySelector('#mymax-prof-banner-pick');
      if (profBPick && profBFile) {
        profBPick.onclick = () => profBFile.click();
        profBFile.onchange = async () => {
          const f = profBFile.files?.[0];
          if (!f) return;
          const key = `banner:${normalizeKey(nInput.value || myName || 'me')}`;
          const saved = await saveBannerMedia(key, f);
          if (saved) {
            const exp = await exportBannerToSharedMedia(key, f);
            if (profBPreset) profBPreset.value = 'none';
            saveProfBanner({
              bannerMediaKey: key,
              bannerMediaType: saved.mediaType,
              bannerUrl: exp.bannerUrl || '',
              bannerDataUrl: exp.bannerDataUrl || '',
              bannerPreset: 'none'
            });
            showToast(saved.mediaType === 'video' ? 'Видеообложка установлена' : (f.type === 'image/gif' ? 'GIF-обложка установлена' : 'Обложка установлена'));
          }
        };
      }
      const profBUrl = body.querySelector('#mymax-prof-banner-url');
      if (profBUrl) {
        profBUrl.onclick = () => {
          const u = prompt('Ссылка на картинку или короткое видео:', myCosmetic.bannerUrl || '');
          if (u === null) return;
          const clean = u.trim();
          if (clean && !/^https?:\/\//i.test(clean)) {
            showToast('Ссылка должна начинаться с http:// или https://');
            return;
          }
          if (profBPreset) profBPreset.value = 'none';
          saveProfBanner({ bannerUrl: clean, bannerDataUrl: '', bannerPreset: 'none', bannerMediaKey: '', bannerMediaType: '' });
          showToast(clean ? 'Баннер по ссылке установлен' : 'Баннер сброшен');
        };
      }
      const profBClear = body.querySelector('#mymax-prof-banner-clear');
      if (profBClear) {
        profBClear.onclick = async () => {
          if (myCosmetic.bannerMediaKey) await deleteBannerMedia(myCosmetic.bannerMediaKey);
          if (profBPreset) profBPreset.value = 'none';
          saveProfBanner({ bannerPreset: 'none', bannerUrl: '', bannerDataUrl: '', bannerMediaKey: '', bannerMediaType: '' });
          showToast('Баннер сброшен');
        };
      }

      const accBtn = body.querySelector('#mymax-prof-accounts-btn');
      if (accBtn) {
        accBtn.onclick = () => openAccountsModal();
      }

      body.querySelector('#mymax-search-btn').onclick = () => {
        const q = normalizeKey(body.querySelector('#mymax-search-uname').value);
        if (!q) return;
        const found = findCosmeticFor('', '', q) || findCosmeticFor(q, '');
        if (found) {
          openProfileCard(found);
        } else {
          showToast(`Пользователь @${q} не найден в реестре`);
        }
      };
      return;
    }

    if (state.activeTab === 'general') {
      body.innerHTML = `
        <div class="mymax-card">
          <div class="mymax-card-title">Приватность и сообщения</div>
          ${toggleRow('askdel', 'Выбор при удалении', 'Предлагает оставить локальную копию при удалении своего сообщения', state.askOnDelete)}
          ${toggleRow('antidel', 'Антиудаление сообщений', 'Сохраняет сообщения, удалённые собеседником', state.antiDelete)}
          ${toggleRow('antiedit', 'История изменений', 'Показывает исходный текст под изменённым сообщением', state.antiEdit)}
          ${toggleRow('ghost', 'Не читать и не печатать', 'Собеседники не видят прочтение (op=50), но локально в списке чатов счётчики сбрасываются', state.ghostRead)}
          ${toggleRow('noonline', 'Скрывать онлайн-статус', 'Блокирует пакеты interactive-активности', state.hideOnline)}
          ${toggleRow('notel', 'Блокировать аналитику (NAV)', 'Отключает отправку навигационной телеметрии MAX', state.blockTelemetry)}
        </div>
        <div class="mymax-card">
          <div class="mymax-card-title">Интерфейс и управление</div>
          ${toggleRow('privacy_blur', 'Режим приватности (Alt+B)', 'Размывает список чатов и переписку до наведения', state.privacyBlur)}
          ${toggleRow('hide_phone', 'Скрывать номер телефона', 'Маскирует номер; нажатие временно раскрывает его', state.hidePhone)}
          ${toggleRow('compact_list', 'Компактный список чатов', 'Уменьшает высоту строк чатов, чтобы больше переписок помещалось на экране', state.compactList)}
          ${toggleRow('confirm_calls', 'Защита от случайного звонка', 'Спрашивает подтверждение перед запуском аудио- или видеозвонка', state.confirmCalls)}
          ${toggleRow('dblclick_copy', 'Копирование по двойному тапу', 'Двойное нажатие по тексту сообщения копирует его в буфер', state.dblClickCopy)}
          ${toggleRow('quick_btn', 'Быстрая кнопка в углу', 'Плавающая кнопка перехода в настройки мода', state.showQuickBtn)}
          ${toggleRow('translator', 'Переводчик у поля ввода', 'Кнопка перевода над полем ввода. Текст уходит во внешний сервис перевода, пока открыта панель', state.translatorOn)}
          <div style="font-size:12px;color:#7f91a4;padding:2px 4px;">Alt+S — сохранить последнее выбранное сообщение в закладки.</div>
        </div>
      `;

      bindToggle(body, 'askdel', 'askOnDelete', 'mymax_askdel');
      bindToggle(body, 'antidel', 'antiDelete', 'mymax_antidel');
      bindToggle(body, 'antiedit', 'antiEdit', 'mymax_antiedit');
      bindToggle(body, 'ghost', 'ghostRead', 'mymax_ghost', applyGhostLocalReadVisuals);
      bindToggle(body, 'noonline', 'hideOnline', 'mymax_noonline');
      bindToggle(body, 'notel', 'blockTelemetry', 'mymax_notel');
      bindToggle(body, 'privacy_blur', 'privacyBlur', 'mymax_privacy_blur', applyStyles);
      bindToggle(body, 'hide_phone', 'hidePhone', 'mymax_hide_phone', applyStyles);
      bindToggle(body, 'compact_list', 'compactList', 'mymax_compact_list', applyStyles);
      bindToggle(body, 'confirm_calls', 'confirmCalls', 'mymax_confirm_calls');
      bindToggle(body, 'dblclick_copy', 'dblClickCopy', 'mymax_dblclick_copy');
      bindToggle(body, 'quick_btn', 'showQuickBtn', 'mymax_quick_btn', syncQuickButton);
      bindToggle(body, 'translator', 'translatorOn', 'mymax_translator', syncTranslator);
      return;
    }

    if (state.activeTab === 'theme') {
      body.innerHTML = `
        <div class="mymax-card">
          <div class="mymax-card-title">Дизайн как в Telegram</div>
          ${toggleRow('tgtheme', 'Дизайн как в Telegram', 'Чёрная OLED-тема, плавающая нижняя панель и стеклянная шапка чата', state.tgTheme)}
          <div class="mymax-grid2">
            <div class="mymax-field">
              <label>Акцентный цвет</label>
              <select class="mymax-select" id="mymax-set-accent">
                <option value="blue" ${state.tgAccent === 'blue' ? 'selected' : ''}>Классический синий</option>
                <option value="violet" ${state.tgAccent === 'violet' ? 'selected' : ''}>Лавандовый</option>
                <option value="emerald" ${state.tgAccent === 'emerald' ? 'selected' : ''}>Изумрудный</option>
                <option value="rose" ${state.tgAccent === 'rose' ? 'selected' : ''}>Розовый</option>
                <option value="amber" ${state.tgAccent === 'amber' ? 'selected' : ''}>Янтарный</option>
              </select>
            </div>
            <div class="mymax-field">
              <label>Фон переписки</label>
              <select class="mymax-select" id="mymax-set-wall">
                <option value="pattern" ${state.tgWallpaper === 'pattern' ? 'selected' : ''}>Паттерн Telegram</option>
                <option value="glow" ${state.tgWallpaper === 'glow' ? 'selected' : ''}>Мягкое свечение</option>
                <option value="solid" ${state.tgWallpaper === 'solid' ? 'selected' : ''}>Однотонный тёмный</option>
                <option value="custom" ${state.tgWallpaper === 'custom' ? 'selected' : ''}>Своё изображение</option>
              </select>
            </div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <button type="button" class="mymax-btn-primary" id="mymax-wall-pick">Загрузить фото обоев</button>
            <button type="button" class="mymax-btn-ghost" id="mymax-wall-clear">Сбросить</button>
            <span id="mymax-wall-status" style="font-size:12px;color:#8fa3b8;">${(blobUrlCache.has(WALLPAPER_MEDIA_KEY) || localStorage.getItem('mymax_wall_dataurl')) ? 'Фото загружено' : 'Фото не выбрано'}</span>
            <input type="file" id="mymax-wall-file" accept="image/*" style="display:none;">
          </div>
          <div class="mymax-field">
            <label>Затемнение своих обоев: <strong id="mymax-wall-dim-val">${state.tgWallDim}%</strong></label>
            <input type="range" min="0" max="80" step="5" value="${state.tgWallDim}" id="mymax-set-wall-dim" style="accent-color:var(--mymax-accent,#3390ec);">
          </div>
          <div class="mymax-field">
            <label>Шрифт приложения</label>
            <select class="mymax-select" id="mymax-set-font">
              ${Object.entries(FONT_PRESETS).map(([k, v]) => `<option value="${k}" ${state.fontFamily === k ? 'selected' : ''}>${v.label}</option>`).join('')}
            </select>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <button type="button" class="mymax-btn-ghost" id="mymax-font-pick">Загрузить свой шрифт (.ttf / .otf)</button>
            <button type="button" class="mymax-btn-ghost" id="mymax-font-clear">Сбросить шрифт</button>
            <span id="mymax-font-status" style="font-size:12px;color:#8fa3b8;">${(blobUrlCache.has(CUSTOM_FONT_MEDIA_KEY) || localStorage.getItem('mymax_custom_font_dataurl')) ? 'Свой шрифт загружен' : ''}</span>
            <input type="file" id="mymax-font-file" accept=".ttf,.otf,.woff,.woff2,font/*" style="display:none;">
          </div>
          <div class="mymax-field">
            <label>Скругление пузырей сообщений: <strong id="mymax-br-val">${state.bubbleRadius}px</strong></label>
            <input type="range" min="8" max="22" step="1" value="${state.bubbleRadius}" id="mymax-set-br" style="accent-color:var(--mymax-accent,#3390ec);">
          </div>
          <div class="mymax-field">
            <label>Размер текста сообщений: <strong id="mymax-fs-val">${state.fontSize ? `${state.fontSize}px` : 'Стандарт'}</strong></label>
            <input type="range" min="0" max="20" step="1" value="${state.fontSize}" id="mymax-set-fs" style="accent-color:var(--mymax-accent,#3390ec);">
            <small style="color:#7f91a4;">0 = стандартный размер MAX; 12–20px = пользовательский размер.</small>
          </div>
        </div>
      `;

      bindToggle(body, 'tgtheme', 'tgTheme', 'mymax_tgtheme', () => {
        syncThemeToAndroidBridge();
        applyStyles();
        tagTelegramLayout();
      });
      body.querySelector('#mymax-set-accent').onchange = (e) => {
        state.tgAccent = e.target.value;
        localStorage.setItem('mymax_tg_accent', state.tgAccent);
        syncThemeToAndroidBridge();
        applyStyles();
      };
      body.querySelector('#mymax-set-wall').onchange = (e) => {
        state.tgWallpaper = e.target.value;
        localStorage.setItem('mymax_tg_wallpaper', state.tgWallpaper);
        syncThemeToAndroidBridge();
        applyStyles();
      };
      const wallFile = body.querySelector('#mymax-wall-file');
      const wallStatus = body.querySelector('#mymax-wall-status');
      const wallSelect = body.querySelector('#mymax-set-wall');
      body.querySelector('#mymax-wall-pick').onclick = () => wallFile.click();
      wallFile.onchange = async () => {
        const file = wallFile.files?.[0];
        if (!file) return;
        const saved = await saveBannerMedia(WALLPAPER_MEDIA_KEY, file);
        try {
          const img = new Image();
          const tmpUrl = URL.createObjectURL(file);
          img.onload = () => {
            try {
              const maxSide = 1280;
              const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
              const c = document.createElement('canvas');
              c.width = Math.max(1, Math.round(img.width * scale));
              c.height = Math.max(1, Math.round(img.height * scale));
              c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
              localStorage.setItem('mymax_wall_dataurl', c.toDataURL('image/jpeg', 0.78));
            } catch {}
            URL.revokeObjectURL(tmpUrl);
          };
          img.src = tmpUrl;
        } catch {}
        if (saved) {
          state.tgWallpaper = 'custom';
          wallSelect.value = 'custom';
          localStorage.setItem('mymax_tg_wallpaper', 'custom');
          wallStatus.textContent = 'Фото загружено';
          syncThemeToAndroidBridge();
          applyStyles();
          showToast('Обои чатов обновлены');
        }
      };
      body.querySelector('#mymax-wall-clear').onclick = async () => {
        await deleteBannerMedia(WALLPAPER_MEDIA_KEY);
        localStorage.removeItem('mymax_wall_dataurl');
        state.tgWallpaper = 'pattern';
        wallSelect.value = 'pattern';
        localStorage.setItem('mymax_tg_wallpaper', 'pattern');
        wallStatus.textContent = 'Фото не выбрано';
        syncThemeToAndroidBridge();
        applyStyles();
        showToast('Свои обои сброшены');
      };
      body.querySelector('#mymax-set-wall-dim').oninput = (e) => {
        state.tgWallDim = Number(e.target.value);
        localStorage.setItem('mymax_tg_walldim', String(state.tgWallDim));
        body.querySelector('#mymax-wall-dim-val').textContent = `${state.tgWallDim}%`;
        syncThemeToAndroidBridge();
        applyStyles();
      };
      const fontSelect = body.querySelector('#mymax-set-font');
      const fontFile = body.querySelector('#mymax-font-file');
      const fontStatus = body.querySelector('#mymax-font-status');
      fontSelect.onchange = (e) => {
        state.fontFamily = e.target.value;
        localStorage.setItem('mymax_font_family', state.fontFamily);
        syncThemeToAndroidBridge();
        applyStyles();
        if (state.fontFamily === 'custom' && !blobUrlCache.has(CUSTOM_FONT_MEDIA_KEY) && !localStorage.getItem('mymax_custom_font_dataurl')) {
          fontFile.click();
        }
      };
      body.querySelector('#mymax-font-pick').onclick = () => fontFile.click();
      fontFile.onchange = async () => {
        const file = fontFile.files?.[0];
        if (!file) return;
        const saved = await saveBannerMedia(CUSTOM_FONT_MEDIA_KEY, file);
        if (file.size <= 3 * 1024 * 1024) {
          try {
            const reader = new FileReader();
            reader.onload = () => {
              try { if (typeof reader.result === 'string') localStorage.setItem('mymax_custom_font_dataurl', reader.result); } catch {}
              applyStyles();
            };
            reader.readAsDataURL(file);
          } catch {}
        }
        if (saved) {
          state.fontFamily = 'custom';
          fontSelect.value = 'custom';
          localStorage.setItem('mymax_font_family', 'custom');
          fontStatus.textContent = file.name.slice(0, 26);
          syncThemeToAndroidBridge();
          applyStyles();
          showToast('Шрифт применён');
        }
      };
      body.querySelector('#mymax-font-clear').onclick = async () => {
        await deleteBannerMedia(CUSTOM_FONT_MEDIA_KEY);
        localStorage.removeItem('mymax_custom_font_dataurl');
        state.fontFamily = 'default';
        fontSelect.value = 'default';
        localStorage.setItem('mymax_font_family', 'default');
        fontStatus.textContent = '';
        syncThemeToAndroidBridge();
        applyStyles();
        showToast('Шрифт сброшен');
      };
      body.querySelector('#mymax-set-br').oninput = (e) => {
        state.bubbleRadius = Number(e.target.value);
        localStorage.setItem('mymax_bubble_radius', String(state.bubbleRadius));
        body.querySelector('#mymax-br-val').textContent = `${state.bubbleRadius}px`;
        syncThemeToAndroidBridge();
        applyStyles();
      };
      body.querySelector('#mymax-set-fs').oninput = (e) => {
        const val = Number(e.target.value);
        state.fontSize = val >= 1 && val < 12 ? 12 : val;
        localStorage.setItem('mymax_font_size', String(state.fontSize));
        body.querySelector('#mymax-fs-val').textContent = state.fontSize ? `${state.fontSize}px` : 'Стандарт';
        syncThemeToAndroidBridge();
        applyStyles();
      };
      return;
    }

    if (state.activeTab === 'admin' && isOwnerAdmin()) {
      const merged = getMergedCosmetics();
      const entries = Object.entries(merged).filter(([, v]) => v && (v.colorMode || v.username || (v.badge && v.badge !== 'none') || v.title));
      const seenLabels = new Set();
      const uniqueRows = [];
      for (const [k, v] of entries) {
        const uniq = v.phone ? `p:${v.phone}` : (v.username ? `u:${normalizeKey(v.username)}` : `t:${normalizeKey(v.target || k)}`);
        if (seenLabels.has(uniq)) continue;
        seenLabels.add(uniq);
        uniqueRows.push([k, v]);
      }

      body.innerHTML = `
        <div class="mymax-card">
          <div class="mymax-card-title">Управление цветами ников (Владелец +7 902 635 8321)</div>
          <div class="mymax-field">
            <label>Пользователь (@юзернейм, имя или телефон)</label>
            <input class="mymax-input" id="mymax-adm-target" placeholder="@username или имя">
          </div>
          <div class="mymax-grid2">
            <div class="mymax-field">
              <label>Цвет ника</label>
              <select class="mymax-select" id="mymax-adm-cmode">
                <option value="">Обычный (сбросить)</option>
                <option value="solid">Однотонный</option>
                <option value="gradient">Градиент</option>
                <option value="rainbow">Радужный перелив</option>
              </select>
            </div>
            <div class="mymax-field">
              <label>Палитра (цвет 1 / цвет 2)</label>
              <div style="display:flex;gap:8px;align-items:center;">
                <input type="color" id="mymax-adm-c1" value="#2AABEE" style="flex:1;height:40px;border-radius:10px;border:1px solid rgba(255,255,255,0.12);background:#141416;padding:2px;">
                <input type="color" id="mymax-adm-c2" value="#FF4D94" style="flex:1;height:40px;border-radius:10px;border:1px solid rgba(255,255,255,0.12);background:#141416;padding:2px;">
              </div>
            </div>
          </div>
          <div class="mymax-grid2">
            <div class="mymax-field">
              <label>Значок (необязательно)</label>
              <select class="mymax-select" id="mymax-adm-badge">
                <option value="__keep__">Не менять</option>
                ${Object.entries(BADGE_PRESETS).map(([k, v]) => `<option value="${k}">${escapeHtml(v.label)}</option>`).join('')}
              </select>
            </div>
            <div class="mymax-field">
              <label>Титул / тег (необязательно)</label>
              <input class="mymax-input" id="mymax-adm-title" placeholder="Напр. VIP или Оставьте пустым">
            </div>
          </div>
          <div>
            <button type="button" class="mymax-btn-primary" id="mymax-adm-apply">Применить пользователю</button>
          </div>
        </div>

        <div class="mymax-card">
          <div class="mymax-card-title">Настроенные пользователи (${uniqueRows.length})</div>
          <div style="display:flex;flex-direction:column;gap:8px;">
            ${uniqueRows.length ? uniqueRows.map(([k, v]) => {
              const labelName = v.target || (v.username ? `@${v.username}` : k);
              return `
                <div style="background:#0a0a0c;border:1px solid rgba(255,255,255,0.06);border-radius:12px;padding:10px 12px;display:flex;justify-content:space-between;align-items:center;gap:8px;">
                  <div style="min-width:0;">
                    <div style="font-size:14px;font-weight:700;display:flex;align-items:center;gap:4px;flex-wrap:wrap;">${buildNicknameHtml(labelName, v)}</div>
                    <div style="font-size:11.5px;color:#8e8e93;">${v.username ? `@${escapeHtml(v.username)}` : escapeHtml(k)}${v.colorMode ? ` · ${escapeHtml(v.colorMode)}` : ''}</div>
                  </div>
                  <button type="button" class="mymax-btn-danger mymax-adm-del" data-key="${escapeHtml(k)}" style="padding:6px 10px;font-size:12px;">Сброс</button>
                </div>
              `;
            }).join('') : '<div style="font-size:13px;color:#8e8e93;">Пока никому не задан цвет.</div>'}
          </div>
        </div>
      `;

      body.querySelector('#mymax-adm-apply').onclick = () => {
        const rawTarget = (body.querySelector('#mymax-adm-target').value || '').trim();
        if (!rawTarget) {
          showToast('Укажите @юзернейм или имя');
          return;
        }
        const isAt = rawTarget.startsWith('@');
        const cleanQuery = normalizeKey(rawTarget);
        const normP = normalizePhone(rawTarget);
        const found = findCosmeticFor(isAt ? '' : rawTarget, normP ? '' : '', cleanQuery, normP) || {};
        const targetKey = normP ? `phone:${normP}` : (isAt ? `@${cleanQuery}` : cleanQuery);

        const cmode = body.querySelector('#mymax-adm-cmode').value;
        const c1 = body.querySelector('#mymax-adm-c1').value;
        const c2 = body.querySelector('#mymax-adm-c2').value;
        const badgeChoice = body.querySelector('#mymax-adm-badge').value;
        const titleChoice = body.querySelector('#mymax-adm-title').value.trim();

        const nextObj = {
          ...found,
          target: found.target || (isAt ? `@${cleanQuery}` : rawTarget),
          username: found.username || (isAt ? cleanQuery : ''),
          phone: found.phone || (normP.length >= 10 ? normP : ''),
          colorMode: cmode,
          color1: c1,
          color2: c2
        };
        if (badgeChoice !== '__keep__') nextObj.badge = badgeChoice;
        if (titleChoice) nextObj.title = titleChoice;

        const saveKeys = new Set([targetKey]);
        if (nextObj.username) saveKeys.add(`@${normalizeKey(nextObj.username)}`);
        if (nextObj.phone) saveKeys.add(`phone:${nextObj.phone}`);
        if (nextObj.target && !nextObj.target.startsWith('@')) saveKeys.add(normalizeKey(nextObj.target));
        if (nextObj.userId) saveKeys.add(`id:${nextObj.userId}`);

        saveKeys.forEach((sk) => {
          state.localCosmetics[sk] = { ...(state.localCosmetics[sk] || {}), ...nextObj };
          state.sharedProfiles[sk] = { ...(state.sharedProfiles[sk] || {}), ...nextObj };
        });
        saveJSON(LOCAL_COSMETICS_KEY, state.localCosmetics);
        saveSharedProfilesToBridge();
        applyCosmetics();
        showToast(`Цвет и стиль применены для ${rawTarget}`);
        renderSettingsContent();
      };

      body.querySelectorAll('.mymax-adm-del').forEach((btn) => {
        btn.onclick = () => {
          const k = btn.dataset.key;
          const obj = merged[k] || {};
          const keysToClear = [k];
          if (obj.username) keysToClear.push(`@${normalizeKey(obj.username)}`);
          if (obj.phone) keysToClear.push(`phone:${obj.phone}`);
          if (obj.target) keysToClear.push(normalizeKey(obj.target));
          keysToClear.forEach((rk) => {
            if (state.localCosmetics[rk]) {
              state.localCosmetics[rk].colorMode = '';
              state.localCosmetics[rk].color1 = '';
              state.localCosmetics[rk].color2 = '';
            }
            if (state.sharedProfiles[rk]) {
              state.sharedProfiles[rk].colorMode = '';
              state.sharedProfiles[rk].color1 = '';
              state.sharedProfiles[rk].color2 = '';
            }
          });
          saveJSON(LOCAL_COSMETICS_KEY, state.localCosmetics);
          saveSharedProfilesToBridge();
          applyCosmetics();
          renderSettingsContent();
          showToast('Цвет ника сброшен');
        };
      });
      return;
    }

    if (state.activeTab === 'archive') {
      body.innerHTML = `
        <div class="mymax-card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <div class="mymax-card-title" style="margin:0;">Закладки (${state.bookmarks.length})</div>
            <button class="mymax-btn-danger" id="mymax-sp-clear-bm">Очистить</button>
          </div>
          <div style="max-height:180px;overflow-y:auto;display:flex;flex-direction:column;gap:6px;">
            ${state.bookmarks.length ? state.bookmarks.map((item) => `
              <div style="background:#0e1621;padding:8px 10px;border-radius:10px;font-size:12px;">
                <div style="display:flex;justify-content:space-between;margin-bottom:3px;">
                  <span style="color:#f5b942;font-weight:700;">Закладка</span>
                  <span style="color:#6c7a89;">${escapeHtml(item.chat)} · ${escapeHtml(item.time || item.at)}</span>
                </div>
                <div style="color:#e2e8f0;word-break:break-word;">${escapeHtml(item.text)}</div>
              </div>
            `).join('') : '<div style="color:#7f91a4;font-size:13px;">Закладок пока нет (ПКМ по сообщению + Alt+S).</div>'}
          </div>
        </div>
        <div class="mymax-card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <div class="mymax-card-title" style="margin:0;">Сохранённые в чатах (${state.persistedDeleted.length})</div>
            <button class="mymax-btn-danger" id="mymax-sp-clear-persisted">Очистить</button>
          </div>
          <div style="font-size:12px;color:#9ab0c4;">Сообщения восстанавливаются внутри своих чатов после перезагрузки и повторного входа.</div>
        </div>
        <div class="mymax-card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <div class="mymax-card-title" style="margin:0;">История удалений (${state.archive.length})</div>
            <button class="mymax-btn-danger" id="mymax-sp-clear-arch">Очистить</button>
          </div>
          <div style="max-height:220px;overflow-y:auto;display:flex;flex-direction:column;gap:6px;">
            ${state.archive.length ? state.archive.map((item) => {
              const badge = item.kind === 'blocked'
                ? '<span style="color:#52b788;font-weight:700;">Собеседник</span>'
                : '<span style="color:#ff8787;font-weight:700;">Оставлено у себя</span>';
              return `<div style="background:#0e1621;padding:8px 10px;border-radius:10px;font-size:12px;">
                <div style="display:flex;justify-content:space-between;margin-bottom:3px;">
                  ${badge}
                  <span style="color:#6c7a89;">${escapeHtml(item.chat)} · ${escapeHtml(item.time || item.at)}</span>
                </div>
                <div style="color:#e2e8f0;word-break:break-word;">${escapeHtml(item.text)}</div>
              </div>`;
            }).join('') : '<div style="color:#7f91a4;font-size:13px;">История пуста.</div>'}
          </div>
        </div>
        <div class="mymax-card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <div class="mymax-card-title" style="margin:0;">Журнал WebSocket</div>
            <button class="mymax-btn-ghost" id="mymax-sp-clear-logs" style="padding:5px 10px;font-size:12px;">Очистить</button>
          </div>
          <div id="mymax-sp-logs" style="max-height:220px;overflow-y:auto;background:#0e1621;padding:8px;border-radius:10px;"></div>
        </div>
      `;

      renderLogsIntoModal();
      body.querySelector('#mymax-sp-clear-bm').onclick = () => {
        state.bookmarks = [];
        saveJSON(BOOKMARKS_KEY, state.bookmarks);
        renderSettingsContent();
      };
      body.querySelector('#mymax-sp-clear-persisted').onclick = () => {
        state.persistedDeleted = [];
        saveJSON(PERSISTED_DELETED_KEY, state.persistedDeleted);
        document.querySelectorAll('.mymax-restored-msg').forEach((el) => el.remove());
        renderSettingsContent();
      };
      body.querySelector('#mymax-sp-clear-arch').onclick = () => {
        state.archive = [];
        saveJSON(ARCHIVE_KEY, state.archive);
        renderSettingsContent();
      };
      body.querySelector('#mymax-sp-clear-logs').onclick = () => {
        state.logs = [];
        renderLogsIntoModal();
      };
    }
  }

  function toggleRow(id, title, desc, checked) {
    return `
      <label class="mymax-row">
        <div class="mymax-row-info">
          <span>${title}</span>
          <small>${desc}</small>
        </div>
        <input type="checkbox" id="mymax-t-${id}" ${checked ? 'checked' : ''}>
      </label>
    `;
  }

  function bindToggle(root, id, key, lsKey, onChange) {
    const el = root.querySelector(`#mymax-t-${id}`);
    if (!el) return;
    el.onchange = (e) => {
      state[key] = e.target.checked;
      localStorage.setItem(lsKey, state[key] ? '1' : '0');
      if (onChange) onChange();
    };
  }

  // Встраиваем баннер (фото/видео) позади аватарки и поле @юзернейм прямо в штатный "Редактировать профиль" MAX
  function injectProfileEditorEnhancements() {
    if (state.settingsOpen || !location.pathname.startsWith('/:settings/profile')) return;
    const pageContent = document.querySelector('main .page-content');
    if (!pageContent) return;

    const topAva = pageContent.querySelector('.avatarWrapper, .picker, .avatarComposition');
    const fieldInputs = Array.from(pageContent.querySelectorAll('input.field'));
    const bioTextarea = pageContent.querySelector('textarea.field');
    if (!topAva || !fieldInputs.length || !bioTextarea) return;

    const firstNameInput = fieldInputs[0];
    const lastNameInput = fieldInputs[1] || firstNameInput;
    const maxName = (firstNameInput?.value || state.myProfile.name || detectOwnMaxName() || '').trim();
    const myKey = normalizeKey(maxName || state.myProfile.username || 'my_profile');
    const getOwnCosmetic = () => findCosmeticFor(maxName, '', state.myProfile.username) || state.localCosmetics[myKey] || {};

    // 1. Обложка-баннер (фото / короткое видео / пресет) прямо позади аватарки наверху формы
    let avaSection = topAva.closest('.avatarWrapper') || topAva;
    while (
      avaSection &&
      avaSection.parentElement &&
      avaSection.parentElement !== pageContent &&
      !avaSection.parentElement.querySelector('input.field, textarea.field')
    ) {
      avaSection = avaSection.parentElement;
    }

    if (avaSection) {
      avaSection.classList.add('mymax-edit-profile-banner-wrap');
      let cover = avaSection.querySelector(':scope > .mymax-edit-profile-cover');
      if (!cover) {
        cover = document.createElement('div');
        cover.className = 'mymax-edit-profile-cover';
        avaSection.prepend(cover);
      }

      const currentCosmetic = getOwnCosmetic();
      const spec = getBannerSpec(currentCosmetic);
      const sig = `${spec.kind}:${spec.value}`;
      if (cover.dataset.mymaxSig !== sig) {
        cover.dataset.mymaxSig = sig;
        renderBannerLayer(cover, currentCosmetic, 'linear-gradient(125deg, #1b2838 0%, #243b55 100%)');
      }

      if (!avaSection.querySelector(':scope > .mymax-edit-banner-btn')) {
        const bannerBtn = document.createElement('button');
        bannerBtn.type = 'button';
        bannerBtn.className = 'mymax-edit-banner-btn';
        bannerBtn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="10.5" r="1.5"/><path d="M21 15l-5-5L5 19"/></svg><span>Обложка</span>`;
        bannerBtn.onclick = () => {
          const fi = document.getElementById('mymax-native-banner-file');
          if (fi) fi.click();
        };
        avaSection.appendChild(bannerBtn);
      }
    }

    // 2. Поля "@Юзернейм" и "Баннер профиля" внутри самой формы редактирования профиля
    if (document.getElementById('mymax-native-profile-extras')) return;

    let anchorAfter = lastNameInput;
    while (anchorAfter && anchorAfter.parentElement && anchorAfter.parentElement !== pageContent) {
      anchorAfter = anchorAfter.parentElement;
    }
    if (!anchorAfter) return;

    const currentCosmetic = getOwnCosmetic();
    const extras = document.createElement('div');
    extras.id = 'mymax-native-profile-extras';
    extras.innerHTML = `
      <div class="mymax-native-pill">
        <div class="mymax-native-pill-row">
          <input class="mymax-native-input" id="mymax-native-uname" maxlength="32"
            value="${escapeHtml(state.myProfile.username ? '@' + state.myProfile.username : '')}"
            placeholder="@юзернейм (RU / EN, от 4 символов)">
          <span class="mymax-native-counter" id="mymax-native-uname-cnt">${(state.myProfile.username || '').length}/32</span>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <small id="mymax-native-uname-hint" style="font-size:11px;color:#7f91a4;">Виден пользователям с модом (от 4 символов)</small>
          <button type="button" class="mymax-native-mini-btn primary" id="mymax-native-save-uname">Применить</button>
        </div>
      </div>

      <div class="mymax-native-pill">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <span style="font-size:13px;font-weight:600;color:#dbe5ef;">Обложка профиля (фото / видео)</span>
          <span id="mymax-native-banner-status" style="font-size:11px;color:#7cc0ff;"></span>
        </div>
        <div class="mymax-native-mini-btns">
          <button type="button" class="mymax-native-mini-btn primary" id="mymax-native-banner-pick">Загрузить</button>
          <select class="mymax-native-mini-btn" id="mymax-native-banner-preset" style="background:#0e1621;">
            ${Object.entries(BANNER_PRESETS).map(([k, v]) => `<option value="${k}" ${(currentCosmetic.bannerPreset || 'none') === k ? 'selected' : ''}>${v.label}</option>`).join('')}
          </select>
          <button type="button" class="mymax-native-mini-btn" id="mymax-native-banner-url">По ссылке</button>
          <button type="button" class="mymax-native-mini-btn" id="mymax-native-banner-clear" style="color:#ff8080;">Сбросить</button>
        </div>
        <input type="file" id="mymax-native-banner-file" accept="image/*,video/mp4,video/webm,video/quicktime" style="display:none;">
      </div>
    `;

    anchorAfter.insertAdjacentElement('afterend', extras);

    const uInput = extras.querySelector('#mymax-native-uname');
    const uCnt = extras.querySelector('#mymax-native-uname-cnt');
    const uHint = extras.querySelector('#mymax-native-uname-hint');
    const bStatus = extras.querySelector('#mymax-native-banner-status');
    const bPreset = extras.querySelector('#mymax-native-banner-preset');
    const bFile = extras.querySelector('#mymax-native-banner-file');

    const updateBannerStatusText = () => {
      const c = getOwnCosmetic();
      if (c.bannerMediaKey && blobUrlCache.has(c.bannerMediaKey)) {
        bStatus.textContent = c.bannerMediaType === 'video' ? 'Видео' : 'Фото';
      } else if (c.bannerUrl) {
        bStatus.textContent = 'По ссылке';
      } else if (c.bannerPreset && c.bannerPreset !== 'none') {
        bStatus.textContent = BANNER_PRESETS[c.bannerPreset]?.label || 'Градиент';
      } else {
        bStatus.textContent = 'Не установлена';
      }
    };

    const refreshNativeUname = () => {
      const cleanRaw = uInput.value.trim().replace(/^@+/, '');
      uCnt.textContent = `${cleanRaw.length}/32`;
      if (!cleanRaw) {
        uHint.textContent = 'Юзернейм (RU / EN буквы, цифры, _, от 4 символов)';
        uHint.style.color = '#7f91a4';
        return true;
      }
      const res = validateUsername(cleanRaw);
      if (!res.ok) {
        uHint.textContent = res.error;
        uHint.style.color = '#ff8080';
        return false;
      }
      if (isUsernameTaken(res.clean, myKey)) {
        uHint.textContent = `@${res.clean} уже занят`;
        uHint.style.color = '#ff8080';
        return false;
      }
      uHint.textContent = `@${res.clean} свободен`;
      uHint.style.color = '#52b788';
      return true;
    };

    const saveOwnProfileExtras = (showMsg = true) => {
      const liveName = (firstNameInput?.value || state.myProfile.name || detectOwnMaxName() || '').trim();
      const targetKey = normalizeKey(liveName || state.myProfile.username || 'my_profile');
      const rawVal = uInput.value.trim().replace(/^@+/, '');
      let cleanUname = state.myProfile.username || '';

      if (!rawVal) {
        cleanUname = '';
      } else {
        const res = validateUsername(rawVal);
        if (!res.ok) {
          if (showMsg) showToast(res.error);
          return false;
        }
        if (isUsernameTaken(res.clean, targetKey)) {
          if (showMsg) showToast(`@${res.clean} уже занят`);
          return false;
        }
        cleanUname = res.clean;
      }

      state.myProfile = {
        ...state.myProfile,
        name: liveName,
        username: cleanUname,
        bio: (bioTextarea?.value || state.myProfile.bio || '').trim()
      };
      saveJSON(MY_PROFILE_KEY, state.myProfile);

      const prev = state.localCosmetics[targetKey] || {};
      const nextEntry = {
        ...prev,
        target: liveName || prev.target || (cleanUname ? `@${cleanUname}` : targetKey),
        username: cleanUname,
        bio: state.myProfile.bio,
        phone: state.builtinDiscovered?.selfPhone || prev.phone || '',
        userId: selfUserId || prev.userId || ''
      };
      state.localCosmetics[targetKey] = nextEntry;
      saveJSON(LOCAL_COSMETICS_KEY, state.localCosmetics);
      publishOwnProfileToShared(nextEntry);
      applyCosmetics();
      if (showMsg) {
        showToast(cleanUname ? `Сохранено: @${cleanUname}` : 'Профиль сохранён');
      }
      return true;
    };

    const updateOwnBanner = (patch) => {
      const liveName = (firstNameInput?.value || state.myProfile.name || detectOwnMaxName() || '').trim();
      const targetKey = normalizeKey(liveName || state.myProfile.username || 'my_profile');
      const prev = state.localCosmetics[targetKey] || {};
      const nextEntry = {
        ...prev,
        target: liveName || prev.target || (state.myProfile.username ? `@${state.myProfile.username}` : targetKey),
        username: state.myProfile.username || prev.username || '',
        bio: state.myProfile.bio || prev.bio || '',
        phone: state.builtinDiscovered?.selfPhone || prev.phone || '',
        userId: selfUserId || prev.userId || '',
        ...patch
      };
      state.localCosmetics[targetKey] = nextEntry;
      saveJSON(LOCAL_COSMETICS_KEY, state.localCosmetics);
      publishOwnProfileToShared(nextEntry);
      updateBannerStatusText();
      // Мгновенно перерисовываем обложку позади аватарки
      const cover = avaSection?.querySelector(':scope > .mymax-edit-profile-cover');
      if (cover) {
        cover.dataset.mymaxSig = '';
        renderBannerLayer(cover, state.localCosmetics[targetKey], 'linear-gradient(125deg, #1b2838 0%, #243b55 100%)');
      }
      applyCosmetics();
    };

    uInput.addEventListener('input', refreshNativeUname);
    refreshNativeUname();
    updateBannerStatusText();

    extras.querySelector('#mymax-native-save-uname').onclick = () => saveOwnProfileExtras(true);
    extras.querySelector('#mymax-native-banner-pick').onclick = () => bFile.click();

    bFile.onchange = async () => {
      const file = bFile.files?.[0];
      if (!file) return;
      const liveName = (firstNameInput?.value || state.myProfile.name || 'me').trim();
      const mediaKey = `banner:${normalizeKey(liveName)}`;
      const saved = await saveBannerMedia(mediaKey, file);
      if (saved) {
        const exp = await exportBannerToSharedMedia(mediaKey, file);
        updateOwnBanner({
          bannerMediaKey: mediaKey,
          bannerMediaType: saved.mediaType,
          bannerUrl: exp.bannerUrl || '',
          bannerDataUrl: exp.bannerDataUrl || '',
          bannerPreset: 'none'
        });
        bPreset.value = 'none';
        showToast(saved.mediaType === 'video' ? 'Видеообложка установлена' : (file.type === 'image/gif' ? 'GIF-обложка установлена' : 'Обложка установлена'));
      }
    };

    bPreset.onchange = () => {
      updateOwnBanner({ bannerPreset: bPreset.value, bannerUrl: '', bannerDataUrl: '', bannerMediaKey: '', bannerMediaType: '' });
      showToast('Обложка применена');
    };

    extras.querySelector('#mymax-native-banner-url').onclick = () => {
      const url = prompt('Ссылка на изображение или короткое видео (PNG, JPG, GIF, MP4, WebM):', getOwnCosmetic().bannerUrl || '');
      if (url === null) return;
      const clean = url.trim();
      if (clean && !/^https?:\/\//i.test(clean)) {
        showToast('Ссылка должна начинаться с http:// или https://');
        return;
      }
      bPreset.value = 'none';
      updateOwnBanner({ bannerUrl: clean, bannerDataUrl: '', bannerPreset: 'none', bannerMediaKey: '', bannerMediaType: '' });
      showToast(clean ? 'Обложка по ссылке установлена' : 'Обложка удалена');
    };

    extras.querySelector('#mymax-native-banner-clear').onclick = async () => {
      const c = getOwnCosmetic();
      if (c.bannerMediaKey) await deleteBannerMedia(c.bannerMediaKey);
      bPreset.value = 'none';
      updateOwnBanner({ bannerPreset: 'none', bannerUrl: '', bannerDataUrl: '', bannerMediaKey: '', bannerMediaType: '' });
      showToast('Обложка удалена');
    };

    // При клике на штатную кнопку MAX "Сохранить" автоматически сохраняем и @юзернейм
    const pageInner = pageContent.closest('.page-inner');
    const maxSaveBtn = pageInner?.querySelector('.page-footer button.button--primary') || pageContent.querySelector('button.button--primary');
    if (maxSaveBtn && !maxSaveBtn.dataset.mymaxHooked) {
      maxSaveBtn.dataset.mymaxHooked = '1';
      maxSaveBtn.addEventListener('click', () => {
        saveOwnProfileExtras(false);
      }, true);
    }
  }

  // ==================== МУЛЬТИАККАУНТ (ANDROID WEBVIEW PROFILES) ====================

  function syncThemeToAndroidBridge() {
    try {
      const bridge = window.MyMAXAndroidBridge;
      if (!bridge?.saveSharedThemeJson) return;
      bridge.saveSharedThemeJson(JSON.stringify({
        tgTheme: state.tgTheme,
        tgAccent: state.tgAccent,
        tgWallpaper: state.tgWallpaper,
        tgWallDim: state.tgWallDim,
        fontFamily: state.fontFamily,
        bubbleRadius: state.bubbleRadius,
        fontSize: state.fontSize
      }));
    } catch {}
  }

  function hasNativeAccounts() {
    try {
      return Boolean(window.MyMAXAndroidBridge && typeof window.MyMAXAndroidBridge.getAccountsJson === 'function');
    } catch {
      return false;
    }
  }

  function getNativeAccountsState() {
    try {
      const bridge = window.MyMAXAndroidBridge;
      if (!bridge?.getAccountsJson) return { activeId: '', multiProfileSupported: false, accounts: [] };
      const parsed = JSON.parse(bridge.getAccountsJson() || '{}');
      return {
        activeId: parsed.activeId || '',
        multiProfileSupported: Boolean(parsed.multiProfileSupported),
        accounts: Array.isArray(parsed.accounts) ? parsed.accounts : []
      };
    } catch {
      return { activeId: '', multiProfileSupported: false, accounts: [] };
    }
  }

  let lastSyncedMetaSig = '';
  function syncAccountMetaToAndroid() {
    try {
      const bridge = window.MyMAXAndroidBridge;
      if (!bridge?.updateCurrentAccountMeta) return;
      const isLoggedInUi = Boolean(document.querySelector('nav.navigation, aside.aside, aside .settingsTab'));
      if (!isLoggedInUi) return;

      const label = (state.myProfile.name || detectOwnMaxName() || '').trim();
      const uname = (state.myProfile.username || '').trim();
      if (!label && !uname) return;

      const sig = `${label}|${uname}`;
      if (sig === lastSyncedMetaSig) return;
      lastSyncedMetaSig = sig;
      bridge.updateCurrentAccountMeta(label, uname);
    } catch {}
  }

  function openAccountsModal() {
    if (!document.body || !hasNativeAccounts()) return;
    const old = document.getElementById('mymax-accounts-modal-bg');
    if (old) old.remove();

    const data = getNativeAccountsState();
    const bg = document.createElement('div');
    bg.id = 'mymax-accounts-modal-bg';

    const closeSvg = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>`;
    const checkSvg = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#5eb5f7" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;
    const trashSvg = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>`;

    const itemsHtml = data.accounts.map((acc) => {
      const name = acc.label || 'Аккаунт';
      const initial = (name[0] || 'M').toUpperCase();
      const subParts = [];
      if (acc.username) subParts.push(`@${acc.username}`);
      subParts.push(acc.isActive ? 'Активный' : 'Сессия сохранена');
      const canDelete = !acc.isActive && !acc.isDefault && data.accounts.length > 1;
      return `
        <div class="mymax-acc-item ${acc.isActive ? 'active' : ''}" data-acc-id="${escapeHtml(acc.id)}">
          <div class="mymax-acc-ava">${escapeHtml(initial)}</div>
          <div class="mymax-acc-meta">
            <div class="mymax-acc-name">${escapeHtml(name)}</div>
            <div class="mymax-acc-sub">${escapeHtml(subParts.join(' · '))}</div>
          </div>
          ${acc.isActive ? checkSvg : ''}
          ${canDelete ? `<button type="button" class="mymax-acc-del" data-del-id="${escapeHtml(acc.id)}" title="Удалить сессию">${trashSvg}</button>` : ''}
        </div>
      `;
    }).join('');

    bg.innerHTML = `
      <div class="mymax-acc-sheet">
        <div class="mymax-acc-header">
          <div>
            <div style="font-size:16px;font-weight:700;">Аккаунты</div>
            <div style="font-size:12px;color:#7f91a4;">Переключение без выхода из текущего профиля</div>
          </div>
          <button type="button" class="mymax-sp-back" id="mymax-acc-close" aria-label="Закрыть">${closeSvg}</button>
        </div>
        ${!data.multiProfileSupported ? `
          <div style="background:rgba(255,85,85,0.12);border:1px solid rgba(255,85,85,0.3);color:#ff9b9b;padding:10px 12px;border-radius:10px;font-size:12px;">
            На устройстве установлена устаревшая версия Android System WebView. Обновите её в Google Play для изолированных сессий.
          </div>
        ` : ''}
        <div class="mymax-acc-list">${itemsHtml}</div>
        <button type="button" class="mymax-btn-primary" id="mymax-acc-add" style="width:100%;">Добавить аккаунт</button>
      </div>
    `;

    document.body.appendChild(bg);
    const close = () => bg.remove();
    bg.onclick = (e) => { if (e.target === bg) close(); };
    bg.querySelector('#mymax-acc-close').onclick = close;

    bg.querySelectorAll('.mymax-acc-del').forEach((delBtn) => {
      delBtn.onclick = (e) => {
        e.stopPropagation();
        const delId = delBtn.dataset.delId;
        if (!delId) return;
        const ok = window.MyMAXAndroidBridge?.deleteAccount?.(delId);
        if (ok) {
          showToast('Сессия аккаунта удалена');
          openAccountsModal();
        }
      };
    });

    bg.querySelectorAll('.mymax-acc-item').forEach((row) => {
      row.onclick = () => {
        const targetId = row.dataset.accId;
        if (!targetId) return;
        if (targetId === data.activeId) {
          close();
          return;
        }
        close();
        showToast('Переключение аккаунта...');
        window.MyMAXAndroidBridge?.switchAccount?.(targetId);
      };
    });

    bg.querySelector('#mymax-acc-add').onclick = () => {
      if (!data.multiProfileSupported) {
        showToast('Обновите Android System WebView в Google Play');
        return;
      }
      close();
      try {
        const res = JSON.parse(window.MyMAXAndroidBridge.addAccount() || '{}');
        if (!res.ok) showToast(res.error || 'Не удалось создать профиль');
      } catch {}
    };
  }

  function injectAuthAccountSwitcher() {
    if (!document.body || !hasNativeAccounts()) return;
    const isLoggedInUi = Boolean(document.querySelector('nav.navigation, aside.aside, aside .settingsTab'));
    const existing = document.getElementById('mymax-auth-accounts-bar');

    if (isLoggedInUi) {
      if (existing) existing.remove();
      return;
    }

    const data = getNativeAccountsState();
    if (data.accounts.length <= 1) {
      if (existing) existing.remove();
      return;
    }

    if (existing) {
      const lbl = existing.querySelector('[data-mymax-auth-cnt]');
      if (lbl) lbl.textContent = `Сменить аккаунт (${data.accounts.length})`;
      return;
    }

    const bar = document.createElement('div');
    bar.id = 'mymax-auth-accounts-bar';
    bar.innerHTML = `
      <button type="button" class="mymax-auth-switch-btn" id="mymax-auth-switch-btn">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#5eb5f7" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
        <span data-mymax-auth-cnt>Сменить аккаунт (${data.accounts.length})</span>
      </button>
    `;
    bar.querySelector('#mymax-auth-switch-btn').onclick = openAccountsModal;
    document.body.appendChild(bar);
  }

  function buildSettingsNavCell(settingsTab, id, title, svgHtml, onClick) {
    if (document.getElementById(id)) return;
    const template = Array.from(settingsTab.querySelectorAll('.cell.cell--action')).find(
      (el) => !el.querySelector('.profileAvatar') && !el.querySelector('a.overlay') && el.id !== 'mymax-settings-nav-item' && el.id !== 'mymax-accounts-nav-item'
    );

    let row;
    if (template) {
      row = template.cloneNode(true);
      row.id = id;
      row.classList.remove('cell--highlighted');
      const label = row.querySelector('[data-type="body-strong"], .content span');
      if (label) label.textContent = title;
      const iconSlot = row.querySelector('.before');
      if (iconSlot) {
        const innerIcon = iconSlot.querySelector('.before') || iconSlot;
        innerIcon.innerHTML = svgHtml;
      }
      const btn = row.querySelector('button.overlay');
      if (btn) {
        btn.removeAttribute('aria-labelledby');
        btn.setAttribute('aria-label', title);
      }
    } else {
      row = document.createElement('div');
      row.id = id;
      row.className = 'cell cell--action';
      row.style.cssText = 'display:flex;align-items:center;gap:14px;padding:12px 16px;cursor:pointer;';
      row.innerHTML = `
        <div style="width:24px;height:24px;display:flex;align-items:center;justify-content:center;color:inherit;flex-shrink:0;">
          ${svgHtml}
        </div>
        <span style="font-size:15px;font-weight:500;flex:1;">${escapeHtml(title)}</span>
        <span style="opacity:0.5;font-size:16px;">›</span>
      `;
    }

    row.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      onClick();
    };

    const firstSep = settingsTab.querySelector('hr, .separator');
    if (firstSep) settingsTab.insertBefore(row, firstSep);
    else settingsTab.prepend(row);
  }

  function injectSettingsTab() {
    const settingsTab = document.querySelector('aside .settingsTab');
    if (!settingsTab) {
      if (state.settingsOpen && !location.pathname.startsWith('/:settings')) {
        closeSettingsPage();
      }
      return;
    }

    const modSvg = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 2L11 13"/><path d="M22 2L15 22L11 13L2 9L22 2Z"/></svg>`;
    const accSvg = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`;

    const needHook = !document.getElementById('mymax-settings-nav-item');

    buildSettingsNavCell(settingsTab, 'mymax-settings-nav-item', 'MyMAX Mod', modSvg, openSettingsPage);
    if (hasNativeAccounts()) {
      buildSettingsNavCell(settingsTab, 'mymax-accounts-nav-item', 'Аккаунты', accSvg, openAccountsModal);
    }

    if (needHook && !settingsTab.dataset.mymaxClickHooked) {
      settingsTab.dataset.mymaxClickHooked = '1';
      settingsTab.addEventListener('click', (ev) => {
        const clickedCell = asElement(ev.target)?.closest('.cell');
        if (clickedCell && clickedCell.id !== 'mymax-settings-nav-item' && clickedCell.id !== 'mymax-accounts-nav-item') {
          closeSettingsPage();
        }
      }, true);
    }

    if (state.wantOpenModOnSettings) {
      openSettingsPage();
    }

    // Подпись канала и версии в самом низу Настроек MAX
    if (!document.getElementById('mymax-settings-footer')) {
      const footer = document.createElement('div');
      footer.id = 'mymax-settings-footer';
      footer.style.cssText = 'padding:18px 16px 26px;text-align:center;display:flex;flex-direction:column;align-items:center;gap:4px;';
      footer.innerHTML = `
        <a href="https://t.me/MyMaxMod" target="_blank" rel="noopener noreferrer"
           style="color:#5eb5f7;font-size:13px;font-weight:600;text-decoration:none;letter-spacing:0.2px;">t.me/MyMaxMod</a>
        <div style="font-size:12px;color:#7f91a4;font-weight:500;">MyMAX v1.8.3</div>
      `;
      settingsTab.appendChild(footer);
    }
  }

  function syncQuickButton() {
    let btn = document.getElementById('mymax-quick-btn');
    if (!state.showQuickBtn) {
      if (btn) btn.remove();
      return;
    }
    if (!document.body || btn) return;
    btn = document.createElement('button');
    btn.id = 'mymax-quick-btn';
    btn.title = 'Открыть MyMAX Mod в Настройках MAX';
    btn.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M22 2L11 13"/><path d="M22 2L15 22L11 13L2 9L22 2Z"/></svg>`;
    btn.onclick = openModInMaxSettings;
    document.body.appendChild(btn);
  }

  // ==================== ВСТРОЕННЫЙ ПЕРЕВОДЧИК (рядом с полем ввода) ====================

  state.translatorOn = localStorage.getItem('mymax_translator') !== '0';

  const TR_LANGS = {
    auto: 'Определить язык', ru: 'Русский', en: 'English', de: 'Deutsch', es: 'Español', fr: 'Français',
    it: 'Italiano', pt: 'Português', tr: 'Türkçe', uk: 'Українська', pl: 'Polski', kk: 'Қазақша',
    'zh-CN': '中文', ja: '日本語', ko: '한국어', ar: 'العربية'
  };
  const trPrefs = {
    from: localStorage.getItem('mymax_tr_from') || 'auto',
    to: localStorage.getItem('mymax_tr_to') || 'en'
  };
  if (!TR_LANGS[trPrefs.from]) trPrefs.from = 'auto';
  if (!TR_LANGS[trPrefs.to] || trPrefs.to === 'auto') trPrefs.to = 'en';

  let trOpen = false;
  let trSeq = 0;
  let trReqSeq = 0;
  let trTimer = null;
  let trResult = '';
  let trLastKey = '';
  let trLastText = '';
  let trLayoutRaf = 0;
  const trPending = new Map();

  // Ответ от Android-моста приходит сюда (мост работает в фоновом потоке и не блокирует страницу)
  window.__mymaxTrResult = function (id, json) {
    const cb = trPending.get(id);
    if (!cb) return;
    trPending.delete(id);
    try { cb(JSON.parse(json)); } catch { cb({ ok: false, error: 'Некорректный ответ сервиса' }); }
  };

  function trBase(code) {
    return String(code || '').split('-')[0].toLowerCase();
  }

  async function trFetchDirect(text, from, to) {
    try {
      const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(from)}&tl=${encodeURIComponent(to)}&dt=t&q=${encodeURIComponent(text)}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const out = (Array.isArray(data[0]) ? data[0] : []).map((p) => (p && p[0]) || '').join('');
      if (out) return { ok: true, text: out, detected: typeof data[2] === 'string' ? data[2] : '' };
    } catch {}
    try {
      const pair = `${from === 'auto' ? 'Autodetect' : from}|${to}`;
      const res = await fetch(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${encodeURIComponent(pair)}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const out = data?.responseData?.translatedText || '';
      if (out) return { ok: true, text: out, detected: '' };
    } catch {}
    return { ok: false, error: 'Не удалось связаться с сервисом перевода' };
  }

  function trRequest(text, from, to) {
    const src = text.slice(0, 3000);
    return new Promise((resolve) => {
      const bridge = window.MyMAXAndroidBridge;
      if (bridge && typeof bridge.translateAsync === 'function') {
        const id = `t${++trReqSeq}`;
        const timer = setTimeout(() => {
          if (trPending.delete(id)) resolve({ ok: false, error: 'Сервис перевода не ответил вовремя' });
        }, 16000);
        trPending.set(id, (r) => { clearTimeout(timer); resolve(r); });
        try {
          bridge.translateAsync(id, src, from, to);
        } catch {
          clearTimeout(timer);
          trPending.delete(id);
          resolve({ ok: false, error: 'Мост Android недоступен' });
        }
        return;
      }
      trFetchDirect(src, from, to).then(resolve);
    });
  }

  function trGetEditor() {
    return document.querySelector('main [data-testid="composer"] [contenteditable="true"], main .composerBarContainer [contenteditable="true"]');
  }

  function trReadText() {
    const ed = trGetEditor();
    return ed ? (ed.innerText || '').replace(/​/g, '').trim() : '';
  }

  function trWriteText(text) {
    const ed = trGetEditor();
    if (!ed) return false;
    ed.focus();
    try {
      const sel = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(ed);
      sel.removeAllRanges();
      sel.addRange(range);
    } catch {}
    let ok = false;
    try { ok = document.execCommand('insertText', false, text); } catch {}
    if (!ok) {
      ed.textContent = text;
      ed.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
    }
    return true;
  }

  function trEnsureStyle() {
    if (document.getElementById('mymax-tr-css') || !document.head) return;
    const s = document.createElement('style');
    s.id = 'mymax-tr-css';
    s.textContent = `
      #mymax-tr-root { position: fixed; right: 12px; bottom: 90px; z-index: 2147482000; display: flex; flex-direction: column; align-items: flex-end; gap: 8px; font-family: Roboto, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; pointer-events: none; }
      #mymax-tr-root > * { pointer-events: auto; }
      .mymax-tr-btn { display: inline-flex; align-items: center; gap: 6px; height: 34px; padding: 0 12px 0 10px; border-radius: 999px; border: 1px solid rgba(255,255,255,0.12); background: rgba(24,24,28,0.92); backdrop-filter: blur(18px) saturate(1.4); -webkit-backdrop-filter: blur(18px) saturate(1.4); color: #e4e4e7; font-size: 12.5px; font-weight: 700; cursor: pointer; box-shadow: 0 6px 20px rgba(0,0,0,0.55); -webkit-tap-highlight-color: transparent; transition: transform 0.15s ease, background 0.15s ease, color 0.15s ease; }
      .mymax-tr-btn:active { transform: scale(0.95); }
      .mymax-tr-btn.on { background: var(--mymax-accent, #2AABEE); color: #ffffff; border-color: transparent; }
      .mymax-tr-panel { display: none; width: min(420px, calc(100vw - 24px)); box-sizing: border-box; padding: 10px; border-radius: 20px; background: rgba(20,20,24,0.96); backdrop-filter: blur(22px) saturate(1.4); -webkit-backdrop-filter: blur(22px) saturate(1.4); border: 1px solid rgba(255,255,255,0.10); box-shadow: 0 14px 40px rgba(0,0,0,0.7); color: #ffffff; flex-direction: column; gap: 8px; }
      .mymax-tr-panel.open { display: flex; animation: mymaxTrIn 0.16s ease-out; }
      @keyframes mymaxTrIn { from { opacity: 0; transform: translateY(8px) scale(0.98); } to { opacity: 1; transform: none; } }
      .mymax-tr-head { display: flex; align-items: center; gap: 6px; }
      .mymax-tr-sel { flex: 1; min-width: 0; height: 34px; border-radius: 999px; border: 1px solid rgba(255,255,255,0.10); background: #1c1c1e; color: #ffffff; font-size: 13px; padding: 0 10px; outline: none; }
      .mymax-tr-ic { width: 34px; height: 34px; flex-shrink: 0; border-radius: 50%; border: none; background: rgba(255,255,255,0.08); color: #e4e4e7; font-size: 15px; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; -webkit-tap-highlight-color: transparent; }
      .mymax-tr-ic:active { background: rgba(255,255,255,0.18); }
      .mymax-tr-out { min-height: 44px; max-height: 34vh; overflow-y: auto; padding: 10px 12px; border-radius: 14px; background: #141416; font-size: 15px; line-height: 1.38; white-space: pre-wrap; word-break: break-word; user-select: text; -webkit-user-select: text; }
      .mymax-tr-out.dim { color: #8e8e93; }
      .mymax-tr-foot { display: flex; align-items: center; gap: 6px; }
      .mymax-tr-info { flex: 1; min-width: 0; font-size: 11.5px; color: #8e8e93; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .mymax-tr-act { height: 34px; padding: 0 14px; border-radius: 999px; border: none; background: rgba(255,255,255,0.08); color: #e4e4e7; font-size: 13px; font-weight: 600; cursor: pointer; -webkit-tap-highlight-color: transparent; }
      .mymax-tr-act.primary { background: var(--mymax-accent, #2AABEE); color: #ffffff; }
      .mymax-tr-act:disabled { opacity: 0.4; cursor: default; }
    `;
    document.head.appendChild(s);
  }

  function trSetOut(text, dim) {
    const out = document.getElementById('mymax-tr-out');
    if (!out) return;
    if (out.textContent !== text) out.textContent = text;
    out.classList.toggle('dim', Boolean(dim));
  }

  function trSetButtons(enabled) {
    const apply = document.getElementById('mymax-tr-apply');
    const copy = document.getElementById('mymax-tr-copy');
    if (apply) apply.disabled = !enabled;
    if (copy) copy.disabled = !enabled;
  }

  function trSyncOpen() {
    const panel = document.getElementById('mymax-tr-panel');
    const btn = document.getElementById('mymax-tr-btn');
    if (panel) panel.classList.toggle('open', trOpen);
    if (btn) btn.classList.toggle('on', trOpen);
  }

  async function trTranslate(force) {
    const info = document.getElementById('mymax-tr-info');
    const src = trReadText();
    trLastText = src;
    if (!src) {
      trResult = '';
      trLastKey = '';
      trSetOut('Напишите текст в поле ввода — перевод появится здесь', true);
      if (info) info.textContent = '';
      trSetButtons(false);
      return;
    }
    const key = `${trPrefs.from}|${trPrefs.to}|${src}`;
    if (!force && key === trLastKey) return;
    trLastKey = key;
    const my = ++trSeq;
    trSetOut('Перевожу…', true);
    trSetButtons(false);

    let to = trPrefs.to;
    let r = await trRequest(src, trPrefs.from, to);
    // Умное направление: пишете по-английски при цели English — переведём на русский, и наоборот
    if (r.ok && trPrefs.from === 'auto' && r.detected && trBase(r.detected) === trBase(to)) {
      const alt = trBase(to) === 'en' ? 'ru' : 'en';
      const r2 = await trRequest(src, 'auto', alt);
      if (r2.ok) { r = r2; to = alt; }
    }
    if (my !== trSeq) return;
    if (!r.ok) {
      trResult = '';
      trSetOut('Не удалось перевести. Проверьте интернет и попробуйте ещё раз.', true);
      if (info) info.textContent = r.error || '';
      return;
    }
    trResult = r.text;
    trSetOut(r.text, false);
    const fromLabel = r.detected ? trBase(r.detected).toUpperCase() : (trPrefs.from === 'auto' ? 'AUTO' : trBase(trPrefs.from).toUpperCase());
    if (info) info.textContent = `${fromLabel} → ${trBase(to).toUpperCase()}`;
    trSetButtons(true);
  }

  function trSchedule() {
    clearTimeout(trTimer);
    trTimer = setTimeout(() => { if (trOpen) trTranslate(false); }, 650);
  }

  function trBuild() {
    if (document.getElementById('mymax-tr-root') || !document.body) return;
    trEnsureStyle();
    const root = document.createElement('div');
    root.id = 'mymax-tr-root';
    const opts = (withAuto) => Object.entries(TR_LANGS)
      .filter(([k]) => withAuto || k !== 'auto')
      .map(([k, v]) => `<option value="${k}">${escapeHtml(v)}</option>`).join('');
    root.innerHTML = `
      <div class="mymax-tr-panel" id="mymax-tr-panel">
        <div class="mymax-tr-head">
          <select class="mymax-tr-sel" id="mymax-tr-from" aria-label="Язык оригинала">${opts(true)}</select>
          <button type="button" class="mymax-tr-ic" id="mymax-tr-swap" title="Поменять языки" aria-label="Поменять языки">⇄</button>
          <select class="mymax-tr-sel" id="mymax-tr-to" aria-label="Язык перевода">${opts(false)}</select>
          <button type="button" class="mymax-tr-ic" id="mymax-tr-close" title="Закрыть" aria-label="Закрыть">✕</button>
        </div>
        <div class="mymax-tr-out dim" id="mymax-tr-out">Напишите текст в поле ввода — перевод появится здесь</div>
        <div class="mymax-tr-foot">
          <span class="mymax-tr-info" id="mymax-tr-info"></span>
          <button type="button" class="mymax-tr-act" id="mymax-tr-copy" disabled>Копировать</button>
          <button type="button" class="mymax-tr-act primary" id="mymax-tr-apply" disabled>Заменить</button>
        </div>
      </div>
      <button type="button" class="mymax-tr-btn" id="mymax-tr-btn" title="Перевести сообщение" aria-label="Перевести сообщение">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 8l6 6"/><path d="M4 14l6-6 2-3"/><path d="M2 5h12"/><path d="M7 2h1"/><path d="M22 22l-5-10-5 10"/><path d="M14 18h6"/></svg>
        <span id="mymax-tr-lbl"></span>
      </button>
    `;
    document.body.appendChild(root);

    const $ = (id) => root.querySelector(`#${id}`);
    const selFrom = $('mymax-tr-from');
    const selTo = $('mymax-tr-to');
    selFrom.value = trPrefs.from;
    selTo.value = trPrefs.to;

    const updateLabel = () => {
      $('mymax-tr-lbl').textContent = trBase(trPrefs.to).toUpperCase();
    };
    updateLabel();

    // Не отбираем фокус у поля ввода при нажатии на кнопки — на телефоне клавиатура не закрывается
    root.addEventListener('mousedown', (e) => {
      if (asElement(e.target)?.closest('button')) e.preventDefault();
    });

    $('mymax-tr-btn').onclick = () => {
      trOpen = !trOpen;
      trSyncOpen();
      if (trOpen) { trLayout(); trTranslate(true); }
    };
    $('mymax-tr-close').onclick = () => { trOpen = false; trSyncOpen(); };
    selFrom.onchange = () => {
      trPrefs.from = selFrom.value;
      localStorage.setItem('mymax_tr_from', trPrefs.from);
      trTranslate(true);
    };
    selTo.onchange = () => {
      trPrefs.to = selTo.value;
      localStorage.setItem('mymax_tr_to', trPrefs.to);
      updateLabel();
      trTranslate(true);
    };
    $('mymax-tr-swap').onclick = () => {
      const oldFrom = trPrefs.from === 'auto' ? (trPrefs.to === 'ru' ? 'en' : 'ru') : trPrefs.from;
      trPrefs.from = trPrefs.to;
      trPrefs.to = oldFrom;
      selFrom.value = trPrefs.from;
      selTo.value = trPrefs.to;
      localStorage.setItem('mymax_tr_from', trPrefs.from);
      localStorage.setItem('mymax_tr_to', trPrefs.to);
      updateLabel();
      trTranslate(true);
    };
    $('mymax-tr-copy').onclick = () => {
      if (!trResult) return;
      navigator.clipboard?.writeText(trResult).then(() => showToast('Перевод скопирован')).catch(() => {});
    };
    $('mymax-tr-apply').onclick = () => {
      if (!trResult) return;
      if (trWriteText(trResult)) {
        trLastKey = '';
        trOpen = false;
        trSyncOpen();
        showToast('Текст заменён переводом');
      } else {
        showToast('Поле ввода не найдено');
      }
    };
  }

  function trLayout() {
    const root = document.getElementById('mymax-tr-root');
    if (!root) return;
    const composer = document.querySelector('main [data-testid="composer"], main .composerBarContainer');
    const rect = composer ? composer.getBoundingClientRect() : null;
    const visible = Boolean(state.translatorOn && rect && rect.height > 0 && getCurrentChatId() && !state.settingsOpen && !state.profileOpen);
    root.style.display = visible ? '' : 'none';
    if (!visible) {
      if (trOpen) { trOpen = false; trSyncOpen(); }
      return;
    }
    const bottom = Math.max(8, Math.round(window.innerHeight - rect.top + 8));
    if (root.style.bottom !== `${bottom}px`) root.style.bottom = `${bottom}px`;
  }

  function trLayoutSoon() {
    if (trLayoutRaf) return;
    trLayoutRaf = requestAnimationFrame(() => { trLayoutRaf = 0; trLayout(); });
  }

  function syncTranslator() {
    if (!document.body) return;
    const root = document.getElementById('mymax-tr-root');
    if (!state.translatorOn) {
      if (root) root.style.display = 'none';
      trOpen = false;
      return;
    }
    trBuild();
    trLayout();
    // Текст в поле мог измениться без события input (например, после отправки сообщения)
    if (trOpen && trReadText() !== trLastText) trSchedule();
  }

  document.addEventListener('input', (e) => {
    if (!trOpen) return;
    const ed = trGetEditor();
    if (ed && e.target && (e.target === ed || ed.contains(e.target))) trSchedule();
  }, true);
  document.addEventListener('keydown', (e) => {
    if (trOpen && e.key === 'Escape') { trOpen = false; trSyncOpen(); }
  }, true);
  window.addEventListener('resize', trLayoutSoon);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', trLayoutSoon);

  // ==================== ИНИЦИАЛИЗАЦИЯ ====================

  function isAppReady() {
    return document.readyState !== 'loading' && Boolean(document.body) && Boolean(document.querySelector('body > div, nav, aside, main'));
  }

  function applyGhostLocalReadVisuals() {
    if (!document.body) return;
    if (!state.ghostRead) {
      document.querySelectorAll('[data-mymax-ghost-hidden="1"]').forEach((el) => {
        el.style.display = '';
        if (el.dataset.mymaxOrigCnt !== undefined) el.textContent = el.dataset.mymaxOrigCnt;
        el.removeAttribute('data-mymax-ghost-hidden');
      });
      document.querySelectorAll('[data-mymax-ghost-divider="1"]').forEach((el) => {
        el.style.display = '';
        el.removeAttribute('data-mymax-ghost-divider');
      });
      return;
    }

    const activeChatId = getCurrentChatId();
    if (activeChatId && !state.settingsOpen) {
      const chatTitle = getActiveChatTitle();
      const tKey = chatTitle && chatTitle !== 'Чат MAX' ? `title:${normalizeKey(chatTitle)}` : '';
      let changed = false;
      const curIdEntry = state.ghostReadMap[activeChatId];
      if (!curIdEntry || curIdEntry.extraUnread !== 0) {
        state.ghostReadMap[activeChatId] = { readAt: Date.now(), extraUnread: 0 };
        changed = true;
      }
      if (tKey) {
        const curTitleEntry = state.ghostReadMap[tKey];
        if (!curTitleEntry || curTitleEntry.extraUnread !== 0) {
          state.ghostReadMap[tKey] = { readAt: Date.now(), extraUnread: 0 };
          changed = true;
        }
      }
      if (changed) saveJSON(GHOST_READ_MAP_KEY, state.ghostReadMap);

      // Скрываем разделитель «Новые сообщения» внутри открытого чата
      document.querySelectorAll('main .history .scrollListContent > div, main .history .scrollListContent span').forEach((el) => {
        const txt = (el.textContent || '').trim();
        if (txt === 'Новые сообщения') {
          const row = el.closest('.item') || el.closest('[class*="separator"]') || el.parentElement;
          if (row && row.dataset.mymaxGhostDivider !== '1' && !row.querySelector('.bubble')) {
            row.style.display = 'none';
            row.dataset.mymaxGhostDivider = '1';
          }
        }
      });
    }

    // Обновляем/скрываем счётчики непрочитанных в списке чатов для локально прочитанных переписок
    document.querySelectorAll('aside .scrollListContent .cell').forEach((cell) => {
      const titleEl = cell.querySelector('h3.title, span.name > span.text, .title');
      const titleKey = titleEl ? normalizeKey(titleEl.textContent || '') : '';
      const entry = titleKey ? state.ghostReadMap[`title:${titleKey}`] : null;
      const counter = cell.querySelector('span.counter--themed');
      if (!counter) return;

      if (!entry) {
        if (counter.dataset.mymaxGhostHidden === '1') {
          counter.style.display = '';
          if (counter.dataset.mymaxOrigCnt !== undefined) counter.textContent = counter.dataset.mymaxOrigCnt;
          counter.removeAttribute('data-mymax-ghost-hidden');
        }
        return;
      }

      if (counter.dataset.mymaxOrigCnt === undefined) {
        counter.dataset.mymaxOrigCnt = (counter.textContent || '').trim();
      }
      counter.dataset.mymaxGhostHidden = '1';
      if (entry.extraUnread > 0) {
        counter.style.display = '';
        const txt = String(entry.extraUnread);
        if (counter.textContent !== txt) counter.textContent = txt;
      } else {
        counter.style.display = 'none';
      }
    });
  }

  function getOwnProfileAvatarUrl() {
    const custom = blobUrlCache.get(PROFILE_AVATAR_MEDIA_KEY)?.url || localStorage.getItem('mymax_prof_ava_dataurl') || '';
    if (custom) return custom;
    const nativeImg = document.querySelector('aside .settingsTab .cell:first-child img.avatarImage, aside .settingsTab .cell:first-child .profileAvatar img');
    if (nativeImg?.src && /^https?:|^data:|^blob:/i.test(nativeImg.src)) {
      try { localStorage.setItem('mymax_own_avatar_url', nativeImg.src); } catch {}
      return nativeImg.src;
    }
    try { return localStorage.getItem('mymax_own_avatar_url') || ''; } catch { return ''; }
  }

  function closeProfilePage() {
    if (!state.profileOpen && !document.getElementById('mymax-profile-page')) return;
    state.profileOpen = false;
    document.body?.classList.remove('mymax-profile-open');
    const profPage = document.getElementById('mymax-profile-page');
    if (profPage) {
      stopBannerVideos(profPage);
      profPage.remove();
    }
    const profBtn = document.querySelector('[data-mymax-profile-tab="1"]');
    if (profBtn) profBtn.classList.remove('mymax-nav-active');
  }

  function formatDisplayPhone(digits) {
    if (!digits) return '';
    const d = String(digits).replace(/\D+/g, '');
    if (d.length === 11 && d.startsWith('7')) {
      return `+7 ${d.slice(1, 4)} ${d.slice(4, 7)}-${d.slice(7, 9)}-${d.slice(9, 11)}`;
    }
    return d.startsWith('+') ? d : `+${d}`;
  }

  function renderProfilePage() {
    const page = document.getElementById('mymax-profile-page');
    if (!page) return;

    refreshSharedProfilesFromBridge();
    const myName = state.myProfile.name || detectOwnMaxName() || 'Мой профиль';
    const ownPhoneDigits = getOwnPhoneDigits();
    const ownPreset = ownPhoneDigits ? BUILTIN_PHONE_COSMETICS[ownPhoneDigits] : null;
    const myKey = normalizeKey(myName);
    const mergedOwn = (ownPhoneDigits && state.sharedProfiles?.[`phone:${ownPhoneDigits}`]) ||
      findCosmeticFor(myName, selfUserId, state.myProfile.username) ||
      (myKey && state.localCosmetics[myKey]) ||
      {};
    const cosmetic = ownPreset ? { ...ownPreset, ...mergedOwn, badge: mergedOwn.badge && mergedOwn.badge !== 'none' ? mergedOwn.badge : ownPreset.badge, title: mergedOwn.title || ownPreset.title } : mergedOwn;
    const avaUrl = getOwnProfileAvatarUrl();
    const initial = (myName[0] || 'М').toUpperCase();
    const phoneText = ownPhoneDigits ? formatDisplayPhone(ownPhoneDigits) : 'Не привязан';
    const cleanUname = (state.myProfile.username || cosmetic.username || '').replace(/^@+/, '');
    const unameText = cleanUname ? `@${cleanUname}` : 'Не указано';
    const bioText = state.myProfile.bio || cosmetic.bio || 'Не указано';
    const hasBanner = getBannerSpec(cosmetic).kind !== 'none';

    let feedHtml = '';
    if (state.profileFeedTab === 'archive') {
      feedHtml = state.archive.length
        ? state.archive.slice(0, 15).map((item) => `
            <div style="background:#141416;border:1px solid rgba(255,255,255,0.05);border-radius:16px;padding:10px 14px;">
              <div style="display:flex;justify-content:space-between;font-size:11px;color:#8e8e93;margin-bottom:4px;">
                <span style="color:#2AABEE;font-weight:600;">${escapeHtml(item.chat || 'Чат MAX')}</span>
                <span>${escapeHtml(item.time || '')}</span>
              </div>
              <div style="font-size:13.5px;color:#f5f5f5;line-height:1.35;">${escapeHtml(item.text || '')}</div>
            </div>
          `).join('')
        : `<div class="mymax-pp-empty">
             <div style="font-size:17px;font-weight:700;">Архив пуст...</div>
             <div style="font-size:13px;color:#8e8e93;max-width:260px;">Удалённые собеседниками сообщения появятся здесь</div>
           </div>`;
    } else {
      feedHtml = state.bookmarks.length
        ? state.bookmarks.slice(0, 15).map((b) => `
            <div style="background:#141416;border:1px solid rgba(255,255,255,0.05);border-radius:16px;padding:10px 14px;">
              <div style="display:flex;justify-content:space-between;font-size:11px;color:#8e8e93;margin-bottom:4px;">
                <span style="color:#2AABEE;font-weight:600;">${escapeHtml(b.chat || 'Закладка')}</span>
                <span>${escapeHtml(b.time || '')}</span>
              </div>
              <div style="font-size:13.5px;color:#f5f5f5;line-height:1.35;">${escapeHtml(b.text || '')}</div>
            </div>
          `).join('')
        : `<div class="mymax-pp-empty">
             <div style="font-size:18px;font-weight:700;">Публикаций пока нет...</div>
             <div style="font-size:13px;color:#8e8e93;max-width:250px;">Сохраняйте важные сообщения в закладки или открывайте архив</div>
           </div>`;
    }

    page.innerHTML = `
      <div class="mymax-pp-wrap">
        <div style="width:100%;position:relative;border-radius:22px;overflow:hidden;${hasBanner ? 'padding:14px 12px 18px;background:#141416;border:1px solid rgba(255,255,255,0.08);' : 'padding-top:2px;'}display:flex;flex-direction:column;align-items:center;gap:12px;">
          ${hasBanner ? '<div id="mymax-pp-banner" style="position:absolute;inset:0;z-index:0;opacity:0.88;"></div><div style="position:absolute;inset:0;z-index:0;background:linear-gradient(180deg,rgba(0,0,0,0.25) 0%,rgba(0,0,0,0.78) 100%);"></div>' : ''}
          <div class="mymax-pp-topbar" style="position:relative;z-index:1;">
            <button type="button" class="mymax-pp-back-btn" id="mymax-pp-back-btn" title="Назад" aria-label="Назад">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>
            </button>
          </div>
          <div class="mymax-pp-avatar" id="mymax-pp-ava-click" title="Сменить фото" style="position:relative;z-index:1;">
            ${avaUrl ? `<img src="${escapeHtml(avaUrl)}" alt="">` : escapeHtml(initial)}
          </div>
          <input type="file" id="mymax-pp-ava-file" accept="image/*" style="display:none;">
          <div class="mymax-pp-name-row" style="position:relative;z-index:1;">
            ${buildNicknameHtml(myName, cosmetic)}
          </div>
          <div class="mymax-pp-status" style="position:relative;z-index:1;">в сети</div>
        </div>

        <div class="mymax-pp-actions">
          <button type="button" class="mymax-pp-act" id="mymax-pp-btn-photo">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>
            <span>Выбрать фото</span>
          </button>
          <button type="button" class="mymax-pp-act" id="mymax-pp-btn-edit">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
            <span>Изменить</span>
          </button>
          <button type="button" class="mymax-pp-act" id="mymax-pp-btn-settings">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.77 1 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
            <span>Настройки</span>
          </button>
        </div>

        <div class="mymax-pp-info-card">
          <div class="mymax-pp-info-row">
            <div class="mymax-pp-info-val" id="mymax-pp-phone-val">${escapeHtml(phoneText)}</div>
            <div class="mymax-pp-info-lbl">Телефон</div>
          </div>
          <div class="mymax-pp-info-row">
            <div class="mymax-pp-info-val" style="color:${cleanUname ? '#2AABEE' : '#8e8e93'};">${escapeHtml(unameText)}</div>
            <div class="mymax-pp-info-lbl">Имя пользователя</div>
          </div>
          <div class="mymax-pp-info-row">
            <div class="mymax-pp-info-val">${escapeHtml(bioText)}</div>
            <div class="mymax-pp-info-lbl">О себе</div>
          </div>
        </div>

        <div class="mymax-pp-seg">
          <button type="button" class="${state.profileFeedTab === 'posts' ? 'active' : ''}" data-feed="posts">Публикации</button>
          <button type="button" class="${state.profileFeedTab === 'archive' ? 'active' : ''}" data-feed="archive">Архив (${state.archive.length})</button>
        </div>

        <div class="mymax-pp-feed">${feedHtml}</div>
      </div>
    `;

    const bannerSlot = page.querySelector('#mymax-pp-banner');
    if (bannerSlot && hasBanner) {
      renderBannerLayer(bannerSlot, cosmetic);
    }
    const backBtn = page.querySelector('#mymax-pp-back-btn');
    if (backBtn) backBtn.onclick = closeProfilePage;
    const fileInp = page.querySelector('#mymax-pp-ava-file');
    const pickAva = () => fileInp.click();
    page.querySelector('#mymax-pp-ava-click').onclick = pickAva;
    page.querySelector('#mymax-pp-btn-photo').onclick = pickAva;
    fileInp.onchange = async () => {
      const f = fileInp.files?.[0];
      if (!f) return;
      await saveBannerMedia(PROFILE_AVATAR_MEDIA_KEY, f);
      try {
        // Полноразмерное фото не влезало в localStorage (квота ~5 МБ) и молча терялось — сохраняем уменьшенную копию
        const rd = new FileReader();
        rd.onload = async () => {
          const small = await compressImageUrlToDataUrl(String(rd.result || ''));
          if (small) { try { localStorage.setItem('mymax_prof_ava_dataurl', small); } catch {} }
        };
        rd.readAsDataURL(f);
      } catch {}
      renderProfilePage();
      injectProfileNavTab();
      showToast('Фото профиля обновлено');
    };
    page.querySelector('#mymax-pp-btn-edit').onclick = () => {
      state.activeTab = 'profile';
      closeProfilePage();
      openModInMaxSettings();
    };
    page.querySelector('#mymax-pp-btn-settings').onclick = () => {
      state.activeTab = 'theme';
      closeProfilePage();
      openModInMaxSettings();
    };
    page.querySelectorAll('.mymax-pp-seg button').forEach((btn) => {
      btn.onclick = () => {
        state.profileFeedTab = btn.dataset.feed;
        renderProfilePage();
      };
    });
  }

  function openProfilePage() {
    if (!document.body) return;
    closeSettingsPage();
    state.profileOpen = true;
    document.body.classList.add('mymax-profile-open');
    let page = document.getElementById('mymax-profile-page');
    if (!page) {
      page = document.createElement('div');
      page.id = 'mymax-profile-page';
      document.body.appendChild(page);
    }
    const profBtn = document.querySelector('[data-mymax-profile-tab="1"]');
    if (profBtn) profBtn.classList.add('mymax-nav-active');
    renderProfilePage();
  }

  function injectProfileNavTab() {
    const navs = Array.from(document.querySelectorAll('nav.tabbar, div.app > nav'));
    if (!navs.length) return;

    navs.forEach((nav) => {
      const btns = Array.from(nav.querySelectorAll('button, a'));
      btns.forEach((btn) => {
        if (btn.closest('#mymax-settings-page, #mymax-profile-page')) return;
        const raw = `${btn.textContent || ''} ${btn.getAttribute('aria-label') || ''} ${btn.getAttribute('title') || ''}`;
        if (btn.dataset.mymaxProfileTab === '1' || /звон|call/i.test(raw)) {
          btn.dataset.mymaxNavKind = 'profile';
          btn.dataset.mymaxProfileTab = '1';
          btn.setAttribute('aria-label', 'Профиль');
          btn.setAttribute('title', 'Профиль');
          btn.classList.toggle('mymax-nav-active', Boolean(state.profileOpen));

          let ov = btn.querySelector(':scope > .mymax-nav-profile-overlay');
          if (!ov) {
            ov = document.createElement('span');
            ov.className = 'mymax-nav-profile-overlay';
            btn.appendChild(ov);
          }
          const avaUrl = getOwnProfileAvatarUrl();
          const initial = (detectOwnMaxName()[0] || 'П').toUpperCase();
          const sig = `${avaUrl}|${initial}|${state.profileOpen ? 1 : 0}`;
          if (ov.dataset.mymaxSig !== sig) {
            ov.dataset.mymaxSig = sig;
            ov.innerHTML = `
              <span class="mymax-nav-prof-ava">${avaUrl ? `<img src="${escapeHtml(avaUrl)}" alt="">` : escapeHtml(initial)}</span>
              <span class="mymax-nav-prof-lbl">Профиль</span>
            `;
          }
        } else if (/контакт|contact/i.test(raw)) {
          btn.dataset.mymaxNavKind = 'contacts';
        } else if (/настро|setting/i.test(raw)) {
          btn.dataset.mymaxNavKind = 'settings';
        } else if (/чат|chat|сообщ/i.test(raw)) {
          btn.dataset.mymaxNavKind = 'chats';
        }
      });

      if (!nav.dataset.mymaxNavHooked) {
        nav.dataset.mymaxNavHooked = '1';
        nav.addEventListener('click', (ev) => {
          const clicked = asElement(ev.target)?.closest('button, a');
          if (!clicked) return;
          if (clicked.dataset.mymaxProfileTab === '1') {
            ev.preventDefault();
            ev.stopPropagation();
            ev.stopImmediatePropagation();
            openProfilePage();
          } else {
            closeProfilePage();
          }
        }, true);
      }
    });
  }

  function injectPeerProfileCard() {
    if (!document.body) return;
    const layout = document.querySelector('main .layout');
    if (!layout) return;
    const currentChatId = /^\/-?\d+/.test(location.pathname) ? location.pathname.slice(1) : '';
    if (!currentChatId || currentChatId.startsWith('-')) {
      document.getElementById('mymax-peer-profile-card')?.remove();
      return;
    }

    const headerEl = layout.querySelector('header');
    if (!headerEl) return;

    refreshSharedProfilesFromBridge();

    // Извлекаем номер телефона из DOM чужого профиля ДО того как скроем его на «Скрыт», чтобы 100% найти профиль по phone
    // .layout переиспользуется между чатами — сбрасываем найденный телефон, иначе значок/баннер прошлого собеседника «перетекает» в новый чат
    if (layout.dataset.mymaxPeerPhoneChat !== currentChatId) {
      delete layout.dataset.mymaxPeerPhone;
      layout.dataset.mymaxPeerPhoneChat = currentChatId;
    }
    if (!layout.dataset.mymaxPeerPhone) {
      layout.querySelectorAll('.mymax-phone-mask, .cell:not(#mymax-peer-profile-card .cell)').forEach((el) => {
        if (layout.dataset.mymaxPeerPhone) return;
        const srcTxt = el.dataset?.mymaxRawPhone || el.textContent || '';
        const m = srcTxt.match(/\+\d[\d\s\-()]{6,}\d/);
        if (m) {
          const digits = normalizePhone(m[0]);
          if (digits.length >= 10) layout.dataset.mymaxPeerPhone = digits;
        }
      });
    }
    const domPhone = layout.dataset.mymaxPeerPhone || '';

    // Скрываем любой открытый номер телефона в чужом профиле MAX
    layout.querySelectorAll('.mymax-phone-mask').forEach((maskEl) => {
      if (maskEl.dataset.mymaxPeerHidden !== '1') {
        maskEl.dataset.mymaxPeerHidden = '1';
        maskEl.textContent = 'Скрыт';
        maskEl.classList.remove('revealed');
        maskEl.style.filter = 'none';
        maskEl.style.color = '#8e8e93';
      }
    });

    const nameEl = headerEl.querySelector('span.name > span.text');
    const peerName = (nameEl?.textContent || '').trim() || getActiveChatTitle();
    const cosmetic = findCosmeticFor(peerName, currentChatId, '', domPhone) || {};
    const peerMeta = contactMetaCache.get(currentChatId) || contactMetaCache.get(dialogToPeerId.get(currentChatId) || '') || contactMetaCache.get(`name:${normalizeKey(peerName)}`) || {};

    // Пробуем вытащить описание и @юзернейм прямо из нативных ячеек .layout если их ещё нет
    let domUname = '';
    let domBio = '';
    layout.querySelectorAll('.cell:not(#mymax-peer-profile-card .cell)').forEach((c) => {
      const txt = (c.innerText || '').trim();
      if (!domUname) {
        // «@» из «О себе» (например «пиши @vasya») не должен считаться юзернеймом: берём @ только из ячейки с подписью юзернейма
        const lines = txt.split('\n').map((x) => x.trim()).filter(Boolean);
        const labeled = lines.some((l) => /^(имя пользователя|username|ссылка)$/i.test(l));
        const mAt = labeled ? txt.match(/@([a-zA-Zа-яА-ЯёЁ0-9_]{3,32})/) : null;
        const mLink = txt.match(/max\.ru\/([a-zA-Z0-9_.-]{3,32})/i);
        if (mAt) domUname = mAt[1];
        else if (mLink && !/^id\d+$/i.test(mLink[1]) && !/^join/i.test(mLink[1])) domUname = mLink[1];
      }
      if (!domBio && /о себе|информация/i.test(txt)) {
        const lines = txt.split('\n').map((x) => x.trim()).filter(Boolean);
        const val = lines.find((l) => !/^(о себе|информация|телефон)$/i.test(l) && !/^\+?\d[\d\s\-()]{5,}$/.test(l) && l !== 'Скрыт');
        if (val) domBio = val;
      }
    });

    const rawUname = (cosmetic.username || peerMeta.username || domUname || '').replace(/^@+/, '');
    const unameDisplay = rawUname ? `@${rawUname}` : 'Не указан';
    const bioDisplay = cosmetic.bio || peerMeta.bio || domBio || 'Пользователь MAX';
    const bannerSpec = getBannerSpec(cosmetic);
    const sig = `${currentChatId}|${domPhone}|${peerName}|${unameDisplay}|${bioDisplay}|${bannerSpec.kind}:${bannerSpec.value?.slice(0, 80)}`;

    let card = document.getElementById('mymax-peer-profile-card');
    if (card && card.dataset.mymaxSig === sig) return;
    if (!card) {
      card = document.createElement('div');
      card.id = 'mymax-peer-profile-card';
      headerEl.after(card);
    }
    card.dataset.mymaxSig = sig;
    card.innerHTML = `
      <div class="mymax-ppc-row">
        <div class="mymax-ppc-val" style="color:#8e8e93;">Скрыт</div>
        <div class="mymax-ppc-lbl">Телефон</div>
      </div>
      <div class="mymax-ppc-row" ${rawUname ? 'style="cursor:pointer;" id="mymax-ppc-copy-u"' : ''}>
        <div class="mymax-ppc-val" style="color:${rawUname ? '#2AABEE' : '#8e8e93'};">${escapeHtml(unameDisplay)}</div>
        <div class="mymax-ppc-lbl">Имя пользователя</div>
      </div>
      <div class="mymax-ppc-row">
        <div class="mymax-ppc-val">${escapeHtml(bioDisplay)}</div>
        <div class="mymax-ppc-lbl">О себе</div>
      </div>
    `;
    const copyRow = card.querySelector('#mymax-ppc-copy-u');
    if (copyRow && rawUname) {
      copyRow.onclick = () => {
        navigator.clipboard?.writeText(`@${rawUname}`).then(() => showToast(`Скопировано: @${rawUname}`)).catch(() => {});
      };
    }
  }

  // Авто-уборщик зависающих тостов и уведомлений MAX (напр. «Вы отменили звонок»)
  function autoDismissStuckNotifications() {
    if (!document.body) return;
    const now = Date.now();
    const candidates = document.querySelectorAll(
      '[role="alert"], [role="status"], [class*="snackbar"], [class*="Snackbar"], [class*="toast"], [class*="Toast"], [class*="notification"], [class*="Notification"]'
    );
    const allChecks = new Set(candidates);

    // Дополнительно проверяем короткие всплывающие плашки MAX со строкой об отмене/ошибке звонка
    document.querySelectorAll('body > div, body > div > div').forEach((node) => {
      if (node.id === 'mymax-toast' || isModElement(node)) return;
      if (node.querySelector('aside, main, nav.tabbar, [data-testid="composer"]')) return;
      const txt = (node.innerText || '').trim();
      if (txt && txt.length <= 120 && /вы отменили звонок|звонок отмен[её]н|абонент не отвечает|не удалось позвонить|ошибка звонка/i.test(txt)) {
        allChecks.add(node);
      }
    });

    allChecks.forEach((el) => {
      if (!el || el.id === 'mymax-toast' || isModElement(el)) return;
      if (el.closest('aside, main .history, main .topbar, nav.tabbar, [data-testid="composer"], #mymax-settings-page, #mymax-profile-page')) return;
      const txt = (el.innerText || '').trim();
      if (!txt || txt.length > 160) return;

      const isCallBanner = /вы отменили звонок|звонок отмен[её]н|абонент не отвечает|не удалось позвонить|ошибка звонка/i.test(txt);
      const maxAge = isCallBanner ? 2200 : 3800;

      if (!el.dataset.mymaxNotifTs) {
        el.dataset.mymaxNotifTs = String(now);
        return;
      }
      const seenAt = Number(el.dataset.mymaxNotifTs) || now;
      if (now - seenAt >= maxAge && el.dataset.mymaxNotifDismissed !== '1') {
        el.dataset.mymaxNotifDismissed = '1';
        const closeBtn = el.querySelector('button[aria-label*="Закрыть"], button[aria-label*="Close"], button');
        if (closeBtn && typeof closeBtn.click === 'function') {
          try { closeBtn.click(); } catch {}
        }
        el.style.transition = 'opacity 0.22s ease, transform 0.22s ease';
        el.style.opacity = '0';
        el.style.pointerEvents = 'none';
        setTimeout(() => {
          if (el.isConnected) el.style.display = 'none';
        }, 230);
      }
    });
  }

  let isSyncing = false;
  function initUI() {
    if (isSyncing || !isAppReady()) return;
    isSyncing = true;
    try {
      if (getCurrentChatId()) closeProfilePage();
      applyStyles();
      injectSettingsTab();
      injectProfileNavTab();
      injectAuthAccountSwitcher();
      syncAccountMetaToAndroid();
      maskPhoneNumbers();
      injectPeerProfileCard();
      injectProfileEditorEnhancements();
      restorePersistedDeletedMessages();
      applyGhostLocalReadVisuals();
      tagTelegramLayout();
      applyCosmetics();
      cleanupHiddenBannerVideos();
      autoDismissStuckNotifications();
      trackMessageEdits();
      syncQuickButton();
      syncTranslator();
    } finally {
      isSyncing = false;
    }
  }

  function scheduleSync() {
    initUI();
    if (getCurrentChatId()) wakeMaxActivity();
  }

  // На телефоне (touchstart / scroll) пробуждаем детектор активности MAX (_T), иначе READ_MESSAGE (op=50) ждёт фокуса
  let lastWakeAt = 0;
  let wakeCoord = 1;
  const wakeMaxActivity = () => {
    if (state.ghostRead || window.__mymaxBackgroundProfile) return;
    const now = Date.now();
    if (now - lastWakeAt < 800) return;
    lastWakeAt = now;
    try {
      wakeCoord = (wakeCoord % 6) + 1;
      window.dispatchEvent(new Event('focus'));
      document.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: wakeCoord, clientY: wakeCoord }));
    } catch {}
  };
  document.addEventListener('touchstart', wakeMaxActivity, { passive: true, capture: true });
  document.addEventListener('touchmove', wakeMaxActivity, { passive: true, capture: true });
  document.addEventListener('pointerdown', wakeMaxActivity, { passive: true, capture: true });
  document.addEventListener('scroll', wakeMaxActivity, { passive: true, capture: true });
  window.addEventListener('focus', () => {
    restorePersistedDeletedMessages();
    applyGhostLocalReadVisuals();
  });

  // Защита от случайного нажатия на кнопку звонка/видеозвонка
  let bypassNextCallClick = false;
  document.addEventListener('click', (e) => {
    if (!state.confirmCalls || bypassNextCallClick || isModElement(e.target)) return;
    const btn = asElement(e.target)?.closest('main .topbar button, main header button');
    if (!btn) return;
    const lbl = `${btn.getAttribute('aria-label') || ''} ${btn.getAttribute('title') || ''} ${btn.textContent || ''}`;
    if (/звон|позвонить|вызов|видеозвон|call/i.test(lbl)) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      if (confirm('Начать звонок?')) {
        bypassNextCallClick = true;
        setTimeout(() => { bypassNextCallClick = false; }, 300);
        btn.click();
      }
    }
  }, true);

  // Перехватываем SPA-навигацию MAX (pushState/replaceState/popstate) для мгновенной отрисовки без мерцания
  const hookHistory = (method) => {
    const orig = history[method];
    if (typeof orig !== 'function') return;
    history[method] = function () {
      const res = orig.apply(this, arguments);
      scheduleSync();
      return res;
    };
  };
  hookHistory('pushState');
  hookHistory('replaceState');
  window.addEventListener('popstate', scheduleSync);

  let observerSyncTimer = null;
  const startObserving = () => {
    preloadAllBannerMedia();
    initUI();
    if (document.body) {
      const isModNode = (node) => {
        const el = asElement(node);
        if (!el) return true;
        if (el.id && el.id.startsWith('mymax-')) return true;
        if (typeof el.className === 'string' && el.className.includes('mymax-')) return true;
        return Boolean(el.closest('#mymax-settings-page, #mymax-profile-page, #mymax-peer-profile-card, .mymax-nav-profile-overlay, #mymax-del-modal-bg, #mymax-profile-modal-bg, #mymax-accounts-modal-bg, #mymax-auth-accounts-bar, #mymax-quick-btn, #mymax-toast, #mymax-tr-root, #mymax-settings-nav-item, #mymax-accounts-nav-item, #mymax-settings-footer, #mymax-native-profile-extras, .mymax-edit-profile-cover, .mymax-phone-mask, .mymax-restored-msg, .mymax-tt-profile-cover'));
      };
      const appObserver = new MutationObserver((mutations) => {
        if (isSyncing) return;
        const onlyMod = mutations.every((m) => {
          if (!isModNode(m.target)) {
            const added = Array.from(m.addedNodes || []);
            const removed = Array.from(m.removedNodes || []);
            if ((added.length || removed.length) && added.every(isModNode) && removed.every(isModNode)) return true;
            return false;
          }
          return true;
        });
        if (!onlyMod && !observerSyncTimer) {
          observerSyncTimer = setTimeout(() => {
            observerSyncTimer = null;
            initUI();
          }, 90);
        }
      });
      appObserver.observe(document.body, { childList: true, subtree: true });
    }
  };

  // Инжектим CSS темы сразу при появлении <head>, даже если <html> ещё создаётся в WebView
  if (document.head) {
    applyStyles();
  } else {
    const headWatcher = new MutationObserver(() => {
      if (document.head) {
        headWatcher.disconnect();
        applyStyles();
      }
    });
    headWatcher.observe(document, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startObserving, { once: true });
  } else {
    startObserving();
  }

  setInterval(initUI, 1500);
  setInterval(autoDismissStuckNotifications, 700);
})();
