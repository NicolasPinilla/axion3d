import { slotLabel } from '../catalog/categories.js';
import { clear, h } from './dom.js';
import { PHOTOPEA, photopea } from './photopea.js';
import { T } from './strings.js';

/** Name of the layer with the UV layout, which is never part of the exported picture. */
const GUIDE = 'UV guia';
/** How often the picture is brought over while "apply by itself" is on. */
const EVERY = 4000;

// Photopea runs old-style JavaScript: no Array methods on its collections, no duplicate().
/** Brings the document of that name to the front; answers "1" when there is one. @param {string} name */
const showScript = (name) =>
  `var f=0; for(var i=0;i<app.documents.length;i++) if(app.documents[i].name==${JSON.stringify(name)}){app.activeDocument=app.documents[i]; f=1;} app.echoToOE(String(f));`;

// "done" comes before the guide is placed: the script answers "0" until its layer is there
const GUIDE_SCRIPT = `var d=app.activeDocument; if(d.layers.length<2) app.echoToOE("0"); else { var g=d.layers[0]; g.name="${GUIDE}"; g.allLocked=true; d.activeLayer=d.layers[d.layers.length-1]; app.echoToOE("1"); }`;

// Hiding the guide would fill the undo history: the state from before the export is put back.
const EXPORT_SCRIPT = `var d=app.activeDocument; var was=d.activeHistoryState; var g=null; for(var i=0;i<d.layers.length;i++) if(d.layers[i].name=="${GUIDE}") g=d.layers[i]; app.echoToOE(d.name); if(g) g.visible=false; d.saveToOE("png"); if(g) d.activeHistoryState=was;`;

/** @param {ArrayBuffer} a @param {ArrayBuffer | undefined} b */
function same(a, b) {
  if (!b || a.byteLength !== b.byteLength) return false;
  const other = new Uint8Array(b);
  return new Uint8Array(a).every((byte, i) => byte === other[i]);
}

/**
 * Photopea beside the 3D view, with one document for every texture edited. It is a third-party
 * site: it is only loaded when asked for.
 * @param {object} host
 * @param {HTMLElement} host.root
 * @param {() => { id: string }[]} host.slots textures of what is on screen
 * @param {(slotId: string) => string} host.nameOf document name of a texture, "owner__slot"
 * @param {(slotId: string) => Promise<Blob>} host.picture what the texture holds now
 * @param {(slotId: string) => string} host.guide its UV layout, as a data URL
 * @param {(slotId: string, file: File) => unknown} host.apply
 * @param {(open: boolean) => void} host.onToggle
 * @param {(message: string) => void} host.showError
 */
export function editorPanel({ root, slots, nameOf, picture, guide, apply, onToggle, showError }) {
  /** @type {ReturnType<typeof photopea> | null} */
  let editor = null;
  let current = '';
  let busy = false;
  let timer = 0;
  /** Live is on from the first opening; unchecking it lasts. */
  let started = false;
  /** The last picture brought over from each document, to skip those that have not changed. @type {Map<string, ArrayBuffer>} */
  const seen = new Map();

  const title = h('h2', {});
  const status = h('p', { class: 'hint', role: 'status' });
  const auto = /** @type {HTMLInputElement} */ (h('input', { type: 'checkbox' }));
  const applyButton = h(
    'button',
    { class: 'btn small primary', onClick: () => void bring(true) },
    T.editorApply,
  );
  const frame = /** @type {HTMLIFrameElement} */ (
    h('iframe', {
      title: 'Photopea',
      // it may run, save and open its own windows, but not take this page somewhere else
      sandbox:
        'allow-scripts allow-same-origin allow-forms allow-popups allow-downloads allow-modals',
      allow: 'clipboard-read; clipboard-write',
    })
  );

  /** Brings the picture over every few seconds while the box is checked. */
  function watch() {
    window.clearInterval(timer);
    if (!auto.checked) return;
    timer = window.setInterval(() => {
      if (!root.isConnected) return window.clearInterval(timer);
      if (!root.hidden) void bring(false, true);
    }, EVERY);
  }

  auto.addEventListener('change', async () => {
    // what is in the editor now is the starting point: only changes from here are applied
    if (auto.checked) await bring(false);
    watch();
  });

  clear(root).append(
    h(
      'div',
      { class: 'editor-bar' },
      title,
      applyButton,
      h('label', { class: 'check' }, auto, T.editorAuto),
      h('button', { class: 'btn small ghost', onClick: close }, T.editorClose),
    ),
    status,
    frame,
  );

  function close() {
    root.hidden = true;
    onToggle(false);
  }

  /** @param {boolean} on */
  function setBusy(on) {
    busy = on;
    applyButton.toggleAttribute('disabled', on);
  }

  /** @param {unknown} error */
  const report = (error) => showError(error instanceof Error ? error.message : T.genericError);

  /**
   * Export the document in front and put it on its texture.
   * @param {boolean} always put it on even when it has not changed
   * @param {boolean} [changes] put it on when it has changed since the last time
   */
  async function bring(always, changes = false) {
    if (!editor || busy) return;
    setBusy(true);
    try {
      const reply = await editor.send(EXPORT_SCRIPT);
      const name = reply.find((r) => typeof r === 'string') ?? '';
      const png = reply.find((r) => r instanceof ArrayBuffer);
      if (!png) return void (always && showError(T.editorEmpty));
      const changed = !same(png, seen.get(name));
      seen.set(name, png);
      if (!always && !(changes && changed)) return;
      // a document of ours belongs to one texture; any other goes on the one being edited
      const slot = name.includes('__') ? slots().find((s) => nameOf(s.id) === name)?.id : current;
      if (!slot || !slots().some((s) => s.id === slot)) return showError(T.editorElsewhere);
      await apply(slot, new File([png], `${slot}.png`, { type: 'image/png' }));
    } catch (e) {
      report(e);
    } finally {
      setBusy(false);
    }
  }

  /** Name and lock the guide once Photopea has placed it. @param {ReturnType<typeof photopea>} on */
  async function lockGuide(on) {
    for (let tries = 0; tries < 100; tries++) {
      const [placed] = await on.send(GUIDE_SCRIPT);
      if (placed === '1') return;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error(T.genericError);
  }

  return {
    /** True once the editor is loaded, with work that leaving the page would lose. */
    loaded: () => editor !== null,

    /** Show the editor with this texture in front. @param {string} slotId */
    async open(slotId) {
      current = slotId;
      title.textContent = `${T.editorTitle}: ${slotLabel(slotId)}`;
      root.hidden = false;
      onToggle(true);
      if (!editor) {
        editor = photopea(frame);
        const config = { environment: { lang: 'es', theme: 2, intro: false } };
        frame.src = `${PHOTOPEA}#${encodeURIComponent(JSON.stringify(config))}`;
      }
      status.textContent = T.editorLoading;
      setBusy(true);
      let fresh = false;
      try {
        await editor.ready;
        const name = nameOf(slotId);
        const [found] = await editor.send(showScript(name));
        if (found !== '1') {
          fresh = true;
          await editor.send(await (await picture(slotId)).arrayBuffer());
          await editor.send(`app.activeDocument.name=${JSON.stringify(name)};`);
          await editor.send(`app.open(${JSON.stringify(guide(slotId))}, null, true);`);
          await lockGuide(editor);
        }
        status.textContent = '';
      } catch (e) {
        // start over next time: the editor is in a state nobody knows
        editor.close();
        editor = null;
        frame.removeAttribute('src');
        status.textContent = '';
        report(e);
        return;
      } finally {
        setBusy(false);
      }
      // what a new document opens with is not a change to put on the truck
      if (fresh) await bring(false);
      if (!started) {
        started = true;
        auto.checked = true;
        watch();
      }
    },
  };
}
