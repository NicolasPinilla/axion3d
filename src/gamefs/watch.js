// A folder of the user's textures, watched so that saving a file in any editor shows on the truck.
// Read only: nothing is written to the folder.

/** @typedef {{ id: string, parts?: string[] }} Slot */

/**
 * The texture a file is meant for, from its name: "general.png", "cab_uv_4096x4096.png" or what the
 * app downloads ("axion3d_<truck>_general_uv_8192x8192.png"). The name of a part that shares a
 * texture counts as that texture. A file named for the trailer never lands on the truck.
 * @param {string} fileName
 * @param {Slot[]} slots textures of the truck on screen
 * @returns {string | null}
 */
export function matchSlot(fileName, slots) {
  const base = fileName
    .toLowerCase()
    .replace(/\.[^.]+$/, '')
    .replace(/ \(\d+\)$/, '')
    .replace(/_uv_\d+x\d+$/, '');
  const fits = slots
    .flatMap((slot) => [slot.id, ...(slot.parts ?? [])].map((name) => ({ slot: slot.id, name })))
    .filter(({ name }) => {
      const part = name.toLowerCase();
      if (base.includes('trailer_') && !part.startsWith('trailer_')) return false;
      return base === part || base.endsWith(`_${part}`) || base.endsWith(`-${part}`);
    });
  return fits.sort((a, b) => b.name.length - a.name.length)[0]?.slot ?? null;
}

/**
 * The files that have to be put on the truck now.
 * @template {{ name: string, lastModified: number, size: number }} F
 * @param {F[]} files
 * @param {Slot[]} slots textures of the truck on screen
 * @param {Map<string, string>} done key of what was last loaded, by file name
 * @param {Map<string, string>} chosen slot picked by hand, by file name; "" leaves the file out
 */
export function pending(files, slots, done, chosen) {
  return [...files]
    .sort((a, b) => a.lastModified - b.lastModified)
    .flatMap((file) => {
      const slot = chosen.get(file.name) ?? matchSlot(file.name, slots);
      if (!slot || !slots.some((s) => s.id === slot)) return [];
      const key = `${slot}|${file.lastModified}|${file.size}`;
      return done.get(file.name) === key ? [] : [{ file, slot, key }];
    });
}

/**
 * The images directly inside a folder.
 * @param {FileSystemDirectoryHandle} handle
 * @returns {Promise<File[]>}
 */
export async function imagesIn(handle) {
  /** @type {File[]} */
  const out = [];
  for await (const entry of /** @type {any} */ (handle).values()) {
    if (entry.kind !== 'file' || !/\.(png|jpe?g|webp)$/i.test(entry.name)) continue;
    try {
      out.push(await entry.getFile());
    } catch {
      // being replaced by the editor: it is there again on the next look
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}
