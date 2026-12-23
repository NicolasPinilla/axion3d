import { describe, expect, it } from 'vitest';
import { buildPmg, encodeToken } from '../test-utils/build-pmg.js';
import {
  decodeToken,
  parsePmg,
  pieceGeometry,
  visibleLocators,
  visibleParts,
  visiblePieces,
  locatorsFor,
  shiftTyre,
  variantOf,
  wheelSide,
} from './pmg.js';

describe('tokens', () => {
  it('round-trips names through the base-38 encoding', () => {
    for (const name of ['mirror', 's_deflector', 'f_intake_cab', 'a1']) {
      expect(decodeToken(encodeToken(name))).toBe(name);
    }
    expect(decodeToken(0n)).toBe('');
  });
});

describe('parsePmg', () => {
  const bytes = buildPmg({
    positions: [
      [0, 0, 0],
      [1, 0, 0],
      [0, 1, 0],
    ],
    normals: [
      [0, 0, 1],
      [0, 0, 1],
      [0, 0, 1],
    ],
    uvSets: [
      [
        [0, 0],
        [1, 0],
        [0, 1],
      ],
      [
        [0.25, 0.25],
        [0.5, 0.25],
        [0.25, 0.5],
      ],
    ],
    indices: [0, 1, 2],
    locators: [
      { name: 'mirror', pos: [0, 2.5, -2.6] },
      { name: 's_deflector', pos: [0, 2.57, -0.45], quat: [0, 0, 1, 0] },
    ],
    material: 3,
  });

  it('reads parts, pieces and locators', () => {
    const pmg = parsePmg(bytes);
    expect(pmg.parts.map((p) => p.name)).toEqual(['body']);
    expect(pmg.pieces).toHaveLength(1);
    expect(pmg.pieces[0]).toMatchObject({
      vertexCount: 3,
      indexCount: 3,
      uvSetCount: 2,
      material: 3,
    });
    expect(pmg.locators.map((l) => l.name)).toEqual(['mirror', 's_deflector']);
    expect(pmg.locators[0].position).toEqual([0, 2.5, -2.6].map(Math.fround));
    expect(pmg.locators[1].rotation).toEqual([0, 0, 1, 0]);
  });

  it('reads vertex attributes and triangles of a piece', () => {
    const pmg = parsePmg(bytes);
    const g = pieceGeometry(pmg, pmg.pieces[0]);
    expect([...g.positions]).toEqual([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    expect([...(g.normals ?? [])]).toEqual([0, 0, 1, 0, 0, 1, 0, 0, 1]);
    expect(g.uvSets).toHaveLength(2);
    expect([...g.uvSets[1]]).toEqual([0.25, 0.25, 0.5, 0.25, 0.25, 0.5]);
    expect([...g.indices]).toEqual([0, 1, 2]);
  });

  it('keeps the parts that are not the UK variant, with their pieces and locators', () => {
    const pmg = parsePmg(bytes);
    expect(visibleParts(pmg).map((p) => p.name)).toEqual(['body']);
    expect(visiblePieces(pmg)).toHaveLength(1);
    expect(visibleLocators(pmg).map((l) => l.name)).toEqual(['mirror', 's_deflector']);
    const uk = {
      ...pmg,
      parts: [
        { ...pmg.parts[0], name: 'interior_uk' },
        { ...pmg.parts[0], name: 'uk' },
      ],
    };
    expect(visibleParts(uk)).toEqual([]);
  });

  it('rejects data that is not a PMG v0x15', () => {
    expect(() => parsePmg(new Uint8Array(200))).toThrow(/PMG/);
    const wrong = bytes.slice();
    wrong[0] = 0x14;
    expect(() => parsePmg(wrong)).toThrow(/versi/i);
  });
});

describe('locatorsFor', () => {
  const found = (/** @type {string} */ slot, /** @type {string[]} */ ...names) =>
    locatorsFor(
      names.map((name) => ({ name })),
      slot,
    ).map((l) => l.name);

  it('finds a mount point by its own name, a cabin suffix, the plural or a number', () => {
    expect(found('mirror', 'mirror_s', 'mirror')).toEqual(['mirror']);
    expect(found('mirror', 'mirror_s')).toEqual(['mirror_s']);
    expect(found('doorstep', 'doorsteps', 'doorsteps')).toEqual(['doorsteps']);
    expect(found('s_mirror', 's_mirror1', 's_mirror2')).toEqual(['s_mirror1', 's_mirror2']);
  });

  it('does not take another mount point that starts the same', () => {
    expect(found('mirror', 'mirror_guard')).toEqual([]);
  });
});

describe('wheelSide', () => {
  const model = /** @type {any} */ ({ pmg: { parts: ['l', 'lr', 'r'].map((name) => ({ name })) } });
  const names = (/** @type {number} */ x) =>
    wheelSide(model, x).pmg.parts.map((/** @type {{ name: string }} */ p) => p.name);

  it('keeps the side that faces out and what both sides share', () => {
    expect(names(1)).toEqual(['lr', 'r']);
    expect(names(-1)).toEqual(['l', 'lr']);
  });
});

describe('shiftTyre', () => {
  const host = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0.8, 0.5, 3];

  it('moves a tyre outwards on either side when the shift is negative', () => {
    expect(shiftTyre(host, 0.8, -0.2)[9]).toBeCloseTo(1);
    expect(shiftTyre(host, -0.8, -0.2)[9]).toBeCloseTo(0.6);
  });
});

describe('variantOf', () => {
  const part = (/** @type {string} */ name) => /** @type {any} */ ({ name });
  const model = {
    pmg: /** @type {any} */ ({ parts: ['body', 'brace_off', 'brace_on', 'reefer'].map(part) }),
    variants: new Map([['insulated', [true, false, true, false]]]),
  };

  it('keeps the parts of the variant, with the legs up', () => {
    expect(
      variantOf(model, 'insulated').pmg.parts.map((/** @type {{ name: string }} */ p) => p.name),
    ).toEqual(['body', 'brace_off']);
  });
});
