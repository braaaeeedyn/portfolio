// lib.js: the small helpers every section shares.
//
//   el(tag, attrs, ...children)   makes an element. attrs: class, text, html, style (object), on<event>,
//                                 data (object), anything else as an attribute. Children: nodes or strings.
//   mountPhoto(host, photo, opts) shows one photo from the manifest in `host` as tiny characters, and
//                                 opens it in the viewer (the real photo) when pressed. The host needs a
//                                 width; its height is set from the photo's shape unless it already has
//                                 one (opts.keepShape). opts.list and opts.index: the photos the viewer
//                                 can step through and this one's place among them. opts.onOpen(photo)
//                                 replaces opening the viewer. opts.ascii: options for the painter (cell,
//                                 focus, ink, duo). Returns the painter's handle.
//   dev                           switches read from the address after '#', e.g. #cell=6&at=y2.
//                                 cell=<n>: character height in CSS pixels. at=<section id>: scroll
//                                 there. freeze=<s>: hold
//                                 every animated drawing at that second. skip: no intro after the lock.
//                                 pw=<password>: unlock without typing; honoured on localhost only.
//                                 The gate also reads lock (show the lock even with pw) and t=<s> (hold
//                                 the film at that second).

import * as Ascii from './ascii.js';
import { Vault } from './vault.js';
import { Viewer } from './viewer.js';

const hash = new URLSearchParams(location.hash.slice(1));
const local = ['localhost', '127.0.0.1'].includes(location.hostname);
export const dev = {
  local,
  pw: local ? hash.get('pw') : null,
  skip: hash.has('skip'),
  at: hash.get('at'),
  freeze: hash.has('freeze') ? Number(hash.get('freeze')) : null,
  cell: hash.has('cell') ? Number(hash.get('cell')) : null,
  has: (k) => hash.has(k),
  get: (k) => hash.get(k),
};
if (dev.cell) Ascii.setCell(dev.cell);
if (dev.freeze != null) Ascii.freeze.at = dev.freeze;

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, val] of Object.entries(attrs || {})) {
    if (val == null || val === false) continue;
    if (k === 'class') node.className = val;
    else if (k === 'text') node.textContent = val;
    else if (k === 'html') node.innerHTML = val;
    else if (k === 'style') Object.assign(node.style, val);
    else if (k === 'data') Object.assign(node.dataset, val);
    else if (k.startsWith('on')) node.addEventListener(k.slice(2).toLowerCase(), val);
    else node.setAttribute(k, val === true ? '' : val);
  }
  node.append(...children.flat().filter((c) => c != null && c !== false));
  return node;
}

export function mountPhoto(host, photo, opts = {}) {
  host.classList.add('ph');
  if (!opts.keepShape) host.style.aspectRatio = `${photo.w} / ${photo.h}`;
  host.tabIndex = 0;
  host.setAttribute('role', 'button');
  host.setAttribute('aria-label', `Open photo ${photo.n}`);
  // The small file is enough until the tile is wider than it has pixels to give.
  const pick = () => {
    const { dpr, cw } = Ascii.metrics(opts.ascii?.cell);
    const cols = host.clientWidth * dpr / cw;
    return cols > photo.tw * 1.15 ? photo.f : photo.t;
  };
  const handle = Ascii.mount(host, () => Vault.image(pick()), { mode: 'photo', ...opts.ascii });
  const open = () => (opts.onOpen ? opts.onOpen(photo) : Viewer.open(opts.list ?? [photo], opts.index ?? 0, host));
  host.addEventListener('click', open);
  host.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
  });
  return handle;
}
