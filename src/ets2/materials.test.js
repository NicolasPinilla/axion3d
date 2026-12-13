import { describe, expect, it } from 'vitest';
import { buildPmd } from '../test-utils/build-pmd.js';
import { classifyMaterial, parseMat, parsePmdMaterials } from './materials.js';

describe('parsePmdMaterials', () => {
  it('lists the material paths of a PMD v4', () => {
    const pmd = buildPmd(['/material/a.mat', '/automat/xx/1234.mat']);
    expect(parsePmdMaterials(pmd)).toEqual(['/material/a.mat', '/automat/xx/1234.mat']);
  });

  it('rejects other versions', () => {
    const pmd = buildPmd(['/a.mat']);
    new DataView(pmd.buffer).setUint32(0, 3, true);
    expect(() => parsePmdMaterials(pmd)).toThrow(/versi/i);
  });
});

describe('parseMat', () => {
  it('reads the effect and the texture sources', () => {
    const text = `material : "eut2.truckpaint.tsnmapuv.rfx"
{
\teffect : "eut2.truckpaint.tsnmapuv.rfx"
\ttexture : 3
\ttexture_name[0] : "texture_base"
\ttexture_base : { source : "/material/truck/paint_base.tobj" }
\ttexture : { source : "/material/x/detail.tobj" }
}`;
    expect(parseMat(text)).toEqual({
      effect: 'eut2.truckpaint.tsnmapuv.rfx',
      sources: ['/material/truck/paint_base.tobj', '/material/x/detail.tobj'],
    });
    expect(parseMat('nothing here')).toEqual({ effect: '', sources: [] });
  });
});

describe('classifyMaterial', () => {
  /** @param {string} effect @param {string[]} [sources] */
  const c = (effect, sources = []) => classifyMaterial({ effect, sources });

  it('marks truckpaint effects as paintable', () => {
    expect(c('eut2.truckpaint.tsnmapuv.rfx')).toMatchObject({ paintable: true, skip: false });
  });

  it('skips shadow-only and overlay materials', () => {
    expect(c('eut2.shadowonly.rfx').skip).toBe(true);
    expect(c('eut2.fakeshadow.rfx').skip).toBe(true);
    expect(c('eut2.dif.over.rfx').skip).toBe(true);
  });

  it('approximates colors for non-paintable materials', () => {
    expect(c('eut2.glass.rfx')).toMatchObject({ color: '#8fb4c8', opacity: 0.35 });
    expect(c('eut2.dif.rfx', ['/m/rubber_black.tobj']).color).toBe('#1a1a1c');
    expect(c('eut2.dif.rfx', ['/m/plastic_hard.tobj']).color).toBe('#2b2b2f');
    expect(c('eut2.dif.rfx', ['/m/alu_brushed.tobj']).color).toBe('#9a9da3');
    expect(c('eut2.dif.rfx', ['/m/unknown.tobj']).color).toBe('#777777');
  });

  it('treats a missing material as plain grey', () => {
    expect(classifyMaterial(null)).toMatchObject({
      paintable: false,
      skip: false,
      color: '#777777',
    });
  });
});
