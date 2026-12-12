import { describe, expect, it } from 'vitest';
import { APP_NAME, gameDirFromEnv } from './config.js';

describe('config', () => {
  it('exposes the app name', () => {
    expect(APP_NAME).toBe('AXION3D');
  });

  it('reads the game folder from AXION3D_GAME_DIR', () => {
    expect(gameDirFromEnv({ AXION3D_GAME_DIR: 'X' })).toBe('X');
  });

  it('returns null when the variable is missing or empty', () => {
    expect(gameDirFromEnv({})).toBeNull();
    expect(gameDirFromEnv({ AXION3D_GAME_DIR: '' })).toBeNull();
  });
});
