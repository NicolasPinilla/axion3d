import { loadSii } from '../sii/sii.js';

const FALLBACK_LANG = 'en_us';

/** Display texts of the game for one language (`@@key@@` tokens in .sii files). */
export class Locale {
  /**
   * @param {string} lang
   * @param {Map<string, string>} texts
   */
  constructor(lang, texts) {
    this.lang = lang;
    this.texts = texts;
  }

  /** @param {string} key */
  get(key) {
    return this.texts.get(key);
  }

  /**
   * Replace every `@@key@@` in a text; an unknown key falls back to the bare key.
   * @param {string} text
   */
  resolve(text) {
    return text.replace(/@@([^@]+)@@/g, (_, key) => this.texts.get(key) ?? key);
  }
}

/**
 * Load a language from `locale.scs`. Falls back to en_us when the language is not installed.
 * @param {import('../vfs/vfs.js').Vfs} vfs
 * @param {string} [lang]
 * @returns {Promise<Locale>}
 */
export async function loadLocale(vfs, lang = FALLBACK_LANG) {
  const use = vfs.has(`locale/${lang}/local.sii`) ? lang : FALLBACK_LANG;
  const path = `locale/${use}/local.sii`;
  if (!vfs.has(path)) throw new Error(`No se encontró el idioma del juego (${path})`);
  const units = await loadSii((p) => vfs.readText(p), path);
  const texts = new Map();
  for (const unit of units) {
    const keys = unit.props.key;
    const vals = unit.props.val;
    if (!Array.isArray(keys) || !Array.isArray(vals)) continue;
    keys.forEach((k, i) => {
      if (k !== undefined && vals[i] !== undefined) texts.set(k, vals[i]);
    });
  }
  return new Locale(use, texts);
}
