export const APP_NAME = 'AXION3D';

/**
 * Folder of the game install used by tests that need real game files.
 * @param {Record<string, string | undefined>} env
 * @returns {string | null}
 */
export function gameDirFromEnv(env) {
  return env.AXION3D_GAME_DIR || null;
}
