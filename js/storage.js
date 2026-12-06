import { DEFAULT_EXHIBITION, SLOT_DEFINITIONS } from './config.js';

const DB_NAME = 'lumiere-gallery-db';
const DB_VERSION = 1;
const STORE_NAME = 'state';
const STATE_KEY = 'exhibition-v1';

function clone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function openDB() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) {
      resolve(null);
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet(key) {
  try {
    const db = await openDB();
    if (!db) return null;
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function idbSet(key, val) {
  try {
    const db = await openDB();
    if (!db) return false;
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const req = tx.objectStore(STORE_NAME).put(val, key);
      req.onsuccess = () => resolve(true);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return false;
  }
}

async function idbDelete(key) {
  try {
    const db = await openDB();
    if (!db) return;
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const req = tx.objectStore(STORE_NAME).delete(key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // ignore
  }
}

function cleanTitleFromFilename(filename) {
  return decodeURIComponent(filename)
    .replace(/\.[^.]+$/, '')
    .replace(/^demo-\d+-/i, '')
    .replace(/[-_]+/g, ' ')
    .trim() || '無題作品';
}

function isLocalDevHost() {
  const h = window.location.hostname;
  return (
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h === '::1' ||
    /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h)
  );
}

export class ExhibitionStorage {
  constructor() {
    this.hasLocalServer = false;
    this.folderFiles = [];
  }

  async load() {
    let serverData = null;
    if (isLocalDevHost()) {
      try {
        const resp = await fetch('/api/photos', { cache: 'no-store' });
        if (resp.ok) {
          serverData = await resp.json();
          this.hasLocalServer = true;
          this.folderFiles = serverData.files || [];
        }
      } catch {
        this.hasLocalServer = false;
      }
    }

    // 1. Prefer live server manifest locally, or static photos/manifest.json on GitHub Pages
    let exhibition = null;
    if (serverData && serverData.manifest && serverData.manifest.slots) {
      exhibition = serverData.manifest;
    } else {
      // On public static hosting (e.g. GitHub Pages), always load published photos/manifest.json first
      try {
        const mResp = await fetch('photos/manifest.json', { cache: 'no-store' });
        if (mResp.ok) {
          const manifest = await mResp.json();
          if (manifest && manifest.slots) exhibition = manifest;
        }
      } catch {
        // fallback below
      }
      if (!exhibition) {
        const saved = await idbGet(STATE_KEY);
        if (saved && saved.slots) exhibition = saved;
      }
    }

    if (!exhibition) {
      exhibition = clone(DEFAULT_EXHIBITION);
    }

    // Auto-discover any newly added non-demo photos in ./photos/ folder!
    if (this.folderFiles.length > 0) {
      const usedUrls = new Set(
        Object.values(exhibition.slots || {})
          .map((s) => s?.imageUrl)
          .filter(Boolean)
      );

      const newUserFiles = this.folderFiles.filter(
        (f) => !f.filename.startsWith('demo-') && !usedUrls.has(f.url)
      );

      if (newUserFiles.length > 0) {
        const emptySlotIds = SLOT_DEFINITIONS.map((d) => d.id).filter(
          (id) => !exhibition.slots?.[id]?.imageUrl
        );
        for (let i = 0; i < newUserFiles.length && i < emptySlotIds.length; i++) {
          const file = newUserFiles[i];
          const slotId = emptySlotIds[i];
          const dt = new Date(file.mtime || Date.now());
          const dateStr = `${dt.getFullYear()}.${String(dt.getMonth() + 1).padStart(2, '0')}`;
          exhibition.slots[slotId] = {
            title: cleanTitleFromFilename(file.filename),
            date: dateStr,
            location: 'photos 資料夾自動載入',
            story: '',
            camera: '',
            frameStyle: 'black',
            imageUrl: file.url,
            visible: true,
          };
        }
      }
    }

    return exhibition;
  }

  async save(exhibition) {
    await idbSet(STATE_KEY, exhibition);

    if (this.hasLocalServer) {
      try {
        await fetch('/api/save-manifest', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(exhibition),
        });
      } catch {
        // IndexedDB save already succeeded
      }
    }
    return true;
  }

  async resetToDemo() {
    await idbDelete(STATE_KEY);
    const fresh = clone(DEFAULT_EXHIBITION);
    await this.save(fresh);
    return fresh;
  }

  async processImageFile(file) {
    const [exif, dataUrl] = await Promise.all([
      extractJpegExif(file).catch(() => ({})),
      resizeImageToDataUrl(file, 2200, 0.9),
    ]);

    let finalUrl = dataUrl;
    if (this.hasLocalServer) {
      try {
        const resp = await fetch('/api/upload', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ filename: file.name, dataUrl }),
        });
        if (resp.ok) {
          const result = await resp.json();
          if (result.url) finalUrl = result.url;
        }
      } catch {
        // Fallback to storing dataUrl directly in IndexedDB
      }
    }

    return {
      imageUrl: finalUrl,
      title: cleanTitleFromFilename(file.name),
      date: exif.date || formatCurrentMonth(),
      camera: exif.camera || '',
    };
  }
}

function formatCurrentMonth() {
  const now = new Date();
  return `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function resizeImageToDataUrl(file, maxEdge = 2200, quality = 0.9) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('讀取檔案失敗'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('無法解析圖片格式'));
      img.onload = () => {
        let w = img.naturalWidth;
        let h = img.naturalHeight;
        if (w > maxEdge || h > maxEdge) {
          const scale = maxEdge / Math.max(w, h);
          w = Math.round(w * scale);
          h = Math.round(h * scale);
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

// Lightweight zero-dependency JPEG EXIF reader (Camera, Focal Length, Aperture, Shutter, ISO, Date)
async function extractJpegExif(file) {
  if (!file.type.includes('jpeg') && !/\.jpe?g$/i.test(file.name)) return {};
  const slice = file.slice(0, 131072);
  const buffer = await slice.arrayBuffer();
  const view = new DataView(buffer);
  if (view.byteLength < 12 || view.getUint16(0, false) !== 0xffd8) return {};

  let offset = 2;
  while (offset + 4 < view.byteLength) {
    const marker = view.getUint16(offset, false);
    offset += 2;
    if (marker === 0xffe1) {
      // APP1 EXIF segment
      if (getString(view, offset + 2, 4) !== 'Exif') return {};
      const tiffStart = offset + 8;
      const little = view.getUint16(tiffStart, false) === 0x4949;
      const firstIfdOffset = view.getUint32(tiffStart + 4, little);
      const ifd0 = readIfd(view, tiffStart, tiffStart + firstIfdOffset, little);
      let exifIfd = {};
      if (ifd0[0x8769]) {
        exifIfd = readIfd(view, tiffStart, tiffStart + ifd0[0x8769], little);
      }

      const model = (ifd0[0x0110] || '').trim();
      const make = (ifd0[0x010f] || '').trim();
      const camName = model
        ? (make && !model.toLowerCase().startsWith(make.toLowerCase().split(' ')[0]) ? `${make} ${model}` : model)
        : make;

      const focal = exifIfd[0x920a] ? `${Math.round(exifIfd[0x920a])}mm` : '';
      const fnum = exifIfd[0x829d] ? `f/${Number(exifIfd[0x829d]).toFixed(1).replace(/\.0$/, '')}` : '';
      let shutter = '';
      if (exifIfd[0x829a]) {
        const exp = exifIfd[0x829a];
        shutter = exp >= 1 ? `${exp.toFixed(1).replace(/\.0$/, '')}s` : `1/${Math.round(1 / exp)}s`;
      }
      const iso = exifIfd[0x8827] ? `ISO ${exifIfd[0x8827]}` : '';

      const rawDate = exifIfd[0x9003] || ifd0[0x0132] || '';
      let date = '';
      const m = rawDate.match(/^(\d{4}):(\d{2})/);
      if (m) date = `${m[1]}.${m[2]}`;

      const camera = [camName, focal, fnum, shutter, iso].filter(Boolean).join(' · ');
      return { camera, date };
    }
    if ((marker & 0xff00) !== 0xff00) break;
    const len = view.getUint16(offset, false);
    offset += len;
  }
  return {};
}

function getString(view, start, length) {
  let out = '';
  for (let i = 0; i < length && start + i < view.byteLength; i++) {
    const code = view.getUint8(start + i);
    if (code === 0) break;
    out += String.fromCharCode(code);
  }
  return out;
}

function readIfd(view, tiffStart, dirStart, little) {
  const tags = {};
  if (dirStart + 2 > view.byteLength) return tags;
  const count = view.getUint16(dirStart, little);
  for (let i = 0; i < count; i++) {
    const entry = dirStart + 2 + i * 12;
    if (entry + 12 > view.byteLength) break;
    const tag = view.getUint16(entry, little);
    const type = view.getUint16(entry + 2, little);
    const num = view.getUint32(entry + 4, little);
    const valOffset = entry + 8;

    if (type === 2) {
      const strStart = num > 4 ? tiffStart + view.getUint32(valOffset, little) : valOffset;
      tags[tag] = getString(view, strStart, num);
    } else if (type === 3) {
      tags[tag] = view.getUint16(valOffset, little);
    } else if (type === 4) {
      tags[tag] = view.getUint32(valOffset, little);
    } else if (type === 5) {
      const rOff = tiffStart + view.getUint32(valOffset, little);
      if (rOff + 8 <= view.byteLength) {
        const n = view.getUint32(rOff, little);
        const d = view.getUint32(rOff + 4, little);
        if (d) tags[tag] = n / d;
      }
    }
  }
  return tags;
}
