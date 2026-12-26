// vault.js: opens the encrypted photos, clips and words in ../vault/ with the password.
//
// tools/build.py writes the vault: meta.json (public: the salt, the number of key-stretching rounds and
// the hint shown on the lock), manifest.bin (everything the page says and the list of pictures) and one
// <id>.bin per picture or clip. Every .bin is 12 bytes of nonce followed by AES-256-GCM ciphertext. The
// key comes from the password by PBKDF2-SHA-256. The password is stored nowhere: it is right when the
// manifest decrypts.
//
//   Vault.hint()            the hint for the lock (a promise).
//   Vault.unlock(password)  the manifest, or null when the password is wrong. Capitals and spaces in
//                           the password do not matter. Throws when the vault cannot be reached.
//   Vault.resume()          the manifest again after a reload in the same tab, or null.
//   Vault.manifest          the manifest once unlocked.
//   Vault.image(id)         a decoded picture for a file id from the manifest: an ImageBitmap, or an
//                           <img> where the browser cannot make a bitmap. Both can be drawn. Cached.
//   Vault.url(id, type)     an object URL for a file id, e.g. url(clip.v, 'video/mp4'), or for <img>.
//                           Cached for the life of the page.
//   Vault.bytes(id)         the decrypted bytes (ArrayBuffer).

const BASE = new URL('../vault/', import.meta.url);
const KEEP = 'k3';
let meta = null, key = null;

const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const toB64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));

async function getMeta() {
  meta ??= await (await fetch(new URL('meta.json', BASE), { cache: 'no-cache' })).json();
  return meta;
}

async function open(k, buf) {
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.slice(0, 12) }, k, buf.slice(12));
}

// The manifest, or null when the key does not open it. A failed download throws instead, so that a
// dropped connection is not mistaken for a wrong password.
async function tryKey(k) {
  const res = await fetch(new URL('manifest.bin', BASE), { cache: 'no-cache' });
  if (!res.ok) throw new Error(`vault: manifest.bin could not be fetched (${res.status})`);
  const buf = await res.arrayBuffer();
  let plain;
  try { plain = await open(k, buf); } catch { return null; }
  Vault.manifest = JSON.parse(new TextDecoder().decode(plain));
  key = k;
  return Vault.manifest;
}

const images = new Map();
const urls = new Map();

export const Vault = {
  manifest: null,

  async hint() { return (await getMeta()).hint || ''; },

  async unlock(password) {
    const m = await getMeta();
    const typed = new TextEncoder().encode(String(password).toLowerCase().replace(/\s+/g, ''));
    const base = await crypto.subtle.importKey('raw', typed, 'PBKDF2', false, ['deriveKey']);
    const k = await crypto.subtle.deriveKey(
      { name: 'PBKDF2', hash: 'SHA-256', salt: fromB64(m.salt), iterations: m.iter },
      base, { name: 'AES-GCM', length: 256 }, true, ['decrypt']);
    const manifest = await tryKey(k);
    if (manifest) {
      try { sessionStorage.setItem(KEEP, toB64(await crypto.subtle.exportKey('raw', k))); } catch { /* private mode */ }
    }
    return manifest;
  },

  async resume() {
    let saved = null;
    try { saved = sessionStorage.getItem(KEEP); } catch { /* private mode */ }
    if (!saved) return null;
    try {
      const k = await crypto.subtle.importKey('raw', fromB64(saved), 'AES-GCM', true, ['decrypt']);
      return await tryKey(k);
    } catch {
      return null;   // the lock is shown instead
    }
  },

  // Asked for up to three times: on a phone a single request is easily dropped.
  async bytes(id) {
    let failure;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch(new URL(id + '.bin', BASE));
        if (!res.ok) throw new Error(`vault: ${id} could not be fetched (${res.status})`);
        return await open(key, await res.arrayBuffer());
      } catch (err) {
        failure = err;
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
      }
    }
    throw failure;
  },

  image(id) {
    if (!images.has(id)) {
      const p = Vault.bytes(id).then((buf) => {
        const blob = new Blob([buf], { type: 'image/webp' });
        // Where the browser cannot make a bitmap from the file directly, an <img> can still decode it.
        return createImageBitmap(blob).catch(() => new Promise((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = () => reject(new Error(`vault: ${id} could not be decoded`));
          img.src = URL.createObjectURL(blob);
        }));
      });
      p.catch(() => images.delete(id));
      images.set(id, p);
      // Keep the newest 160 decoded pictures; older ones are dropped and decoded again if needed.
      if (images.size > 160) images.delete(images.keys().next().value);
    }
    return images.get(id);
  },

  url(id, type = 'image/webp') {
    if (!urls.has(id)) {
      const p = Vault.bytes(id).then((buf) => URL.createObjectURL(new Blob([buf], { type })));
      p.catch(() => urls.delete(id));
      urls.set(id, p);
    }
    return urls.get(id);
  },
};
