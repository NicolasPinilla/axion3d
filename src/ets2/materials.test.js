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
      diffuse: null,
    });
    expect(parseMat('nothing here')).toEqual({ effect: '', sources: [], diffuse: null });
  });
});

describe('parseMat diffuse', () => {
  it('reads the diffuse color', () => {
    expect(parseMat('effect : "x" {\n diffuse : { 0.5 , 0.25 , 1.000000 }\n}').diffuse).toEqual([
      0.5, 0.25, 1,
    ]);
  });
});

describe('classifyMaterial', () => {
  /** @param {string} effect @param {string[]} [sources] */
  const c = (effect, sources = []) => classifyMaterial({ effect, sources, diffuse: null });

  it('knows the paint that goes on the second UV set', () => {
    expect(c('eut2.truckpaint.tsnmapuv.airbrush.altuv.rfx').altUv).toBe(true);
    expect(c('eut2.truckpaint.tsnmapuv.rfx').altUv).toBe(false);
  });

  it('marks truckpaint effects as paintable', () => {
    expect(c('eut2.truckpaint.tsnmapuv.rfx')).toMatchObject({ paintable: true, skip: false });
  });

  it('skips shadow-only and overlay materials', () => {
    expect(c('eut2.shadowonly.rfx').skip).toBe(true);
    expect(c('eut2.fakeshadow.rfx').skip).toBe(true);
    expect(c('eut2.dif.over.rfx').skip).toBe(true);
  });

  it('draws reflective tape and lettering laid over a surface, and the lamp textures', () => {
    for (const effect of ['eut2.retroreflective.decal.over.rfx', 'eut2.dif.spec.over.rfx'])
      expect(c(effect, ['/v/x/decals.tobj'])).toMatchObject({
        skip: false,
        overlay: true,
        cutout: true,
        tinted: true,
        map: '/v/x/decals.tobj',
      });
    expect(c('eut2.lamp.add.env.rfx', ['/v/x/lights.tobj']).map).toBe('/v/x/lights.tobj');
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

  it('shows own textures and leaves the shared tiling ones to the color approximation', () => {
    expect(c('eut2.dif.rfx', ['/vehicle/truck/x/detail_c.tobj']).map).toBe(
      '/vehicle/truck/x/detail_c.tobj',
    );
    expect(c('eut2.dif.rfx', ['/vehicle/share/textures/plastic/plastic_base.tobj']).map).toBeNull();
    expect(c('eut2.truckpaint.rfx', ['/vehicle/truck/x/paint.tobj']).map).toBeNull();
  });

  it('knows light panels, cutouts and bare metal', () => {
    expect(c('eut2.dif.lum.spec.lvcol.rfx', ['/m/lights.tobj']).glow).toBe(true);
    expect(c('eut2.dif.spec.weight.add.env.rfx', ['/m/a.tobj']).glow).toBe(false);
    expect(c('eut2.dif.alpha.rfx', ['/m/a.tobj']).cutout).toBe(true);
    expect(c('eut2.dif.rfx', ['/m/alu_brushed.tobj']).metal).toBe(true);
  });

  it('does not draw materials with no effect', () => {
    expect(c('eut2.none.rfx').skip).toBe(true);
  });
});
