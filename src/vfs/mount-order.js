// Archives that make up the base game, lowest priority first. DLC archives overlay them.
const BASE_ORDER = [
  'core',
  'base',
  'base_share',
  'base_cfg',
  'base_map',
  'base_vehicle',
  'def',
  'effect',
  'locale',
  'version',
];

/**
 * Order game archives from lowest to highest priority: base archives, then everything else
 * (DLCs) alphabetically. The exact order among DLCs is a best guess and only matters when two
 * DLCs ship the same file.
 * @param {string[]} fileNames
 * @returns {string[]}
 */
export function mountOrder(fileNames) {
  const rank = (/** @type {string} */ name) => {
    const i = BASE_ORDER.indexOf(name.replace(/\.scs$/, ''));
    return i === -1 ? BASE_ORDER.length : i;
  };
  return fileNames
    .filter((n) => n.endsWith('.scs'))
    .sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : a > b ? 1 : 0));
}

/**
 * Whether an archive belongs to the base game (as opposed to a DLC or another add-on).
 * @param {string} fileName
 */
export function isBaseArchive(fileName) {
  return BASE_ORDER.includes(fileName.replace(/\.scs$/, ''));
}
