/**
 * Combined virtual file system over several HashFS archives. Archives are given from lowest to
 * highest priority; when several contain the same path, the last one wins (as the game does when
 * a DLC overlays base files).
 */
export class Vfs {
  /** @param {import('../hashfs/hashfs.js').HashFS[] | { name: string, fs: import('../hashfs/hashfs.js').HashFS }[]} archives */
  constructor(archives) {
    /** @type {import('../hashfs/hashfs.js').HashFS[]} */
    this.archives = archives.map((a) => ('fs' in a ? a.fs : a));
    this.names = archives.map((a, i) => ('fs' in a ? a.name : this.archives[i].name));
  }

  /** @param {string} path */
  #winner(path) {
    for (let i = this.archives.length - 1; i >= 0; i--) {
      if (this.archives[i].has(path)) return i;
    }
    return -1;
  }

  /** @param {string} path */
  has(path) {
    return this.#winner(path) !== -1;
  }

  /**
   * Name of the archive that supplies a path, or null.
   * @param {string} path
   */
  origin(path) {
    const i = this.#winner(path);
    return i === -1 ? null : this.names[i];
  }

  /**
   * Names of every archive containing a path, highest priority first.
   * @param {string} path
   */
  origins(path) {
    const out = [];
    for (let i = this.archives.length - 1; i >= 0; i--) {
      if (this.archives[i].has(path)) out.push(this.names[i]);
    }
    return out;
  }

  /**
   * @param {string} path
   * @returns {Promise<Uint8Array | null>}
   */
  async read(path) {
    const i = this.#winner(path);
    return i === -1 ? null : this.archives[i].read(path);
  }

  /**
   * @param {string} path a `.tobj` path
   * @returns {Promise<{ width: number, height: number, format: number, mips: number, data: Uint8Array } | null>}
   */
  async readTexture(path) {
    const i = this.#winner(path);
    return i === -1 ? null : this.archives[i].readTexture(path);
  }

  /**
   * @param {string} path
   * @returns {Promise<string | null>}
   */
  async readText(path) {
    const bytes = await this.read(path);
    return bytes ? new TextDecoder().decode(bytes) : null;
  }

  /**
   * Union of the directory listings of every archive that has the directory.
   * @param {string} path
   * @returns {Promise<{ dirs: string[], files: string[] } | null>}
   */
  async list(path) {
    const dirs = new Set();
    const files = new Set();
    let any = false;
    for (const fs of this.archives) {
      if (!fs.has(path)) continue;
      const listing = await fs.list(path);
      if (!listing) continue;
      any = true;
      listing.dirs.forEach((d) => dirs.add(d));
      listing.files.forEach((f) => files.add(f));
    }
    return any ? { dirs: [...dirs].sort(), files: [...files].sort() } : null;
  }
}
