// main.js: starts the page. The gate asks for the password; once it is right the sections are built
// underneath it while the present opens, and the gate lifts when its film ends.
//
// Every part is a module with init(root, manifest, api): root is its element in index.html, manifest is
// what tools/build.py wrote (see that file for its shape), api is the object below.

import * as Ascii from './ascii.js';
import { Vault } from './vault.js';
import { theme } from './theme.js';
import { el, mountPhoto, dev } from './lib.js';
import { Viewer } from './viewer.js';
import { runGate } from './gate.js';
import * as music from './music.js';
import * as hero from './sections/hero.js';
import * as years from './sections/years.js';
import * as booth from './sections/booth.js';
import * as xmas from './sections/xmas.js';
import * as closing from './sections/closing.js';

const api = { Ascii, Vault, Viewer, theme, el, mountPhoto, dev };

const parts = [
  ['viewer', Viewer], ['hero', hero], ['y1', years], ['y2', years], ['y3', years],
  ['booth', booth], ['xmas', xmas], ['closing', closing], ['music', music],
];

function build(manifest) {
  if (dev.local) Object.assign(window, { __api: api, __m: manifest });   // for test scripts
  for (const [id, part] of parts) {
    const root = document.getElementById(id);
    try {
      part.init(root, manifest, api);
    } catch (err) {
      // One broken part must not take the page down with it.
      console.error(`[${id}]`, err);
      if (root.parentElement.id === 'site') root.hidden = true;
    }
  }
  if (dev.at) document.getElementById(dev.at)?.scrollIntoView();
}

// Until the gate lifts, nothing under it can be reached by Tab or by a press.
const under = [document.getElementById('site'), document.getElementById('music')];
under.forEach((node) => { node.inert = true; });
await runGate(document.getElementById('gate'), { ...api, onUnlock: build });
under.forEach((node) => { node.inert = false; });
document.body.classList.remove('locked');
