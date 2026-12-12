import { describe, expect, it } from 'vitest';
import { loadSii, parseSii } from './sii.js';

const SAMPLE = `SiiNunit
{
accessory_cabin_data : l2h1.volvo.fh_2024.cabin
{
\tname: "@@cabin_sleeper@@"
\tprice: 15480
\tdetail_model: "/vehicle/truck/volvo_fh_2024/cabin/sleeper_2024.pmd" # trailing comment
\t// full line comment
\tsuitable_for[]: "a"
\tsuitable_for[]: "b"
\tinfo[2]: "third"
\tinfo[0]: "first"
}

accessory_paint_job_data : .ovr1
{
\tpaint_job_mask: "/x/y.tobj"
}
}
`;

describe('parseSii', () => {
  it('parses units with type, name and properties', () => {
    const units = parseSii(SAMPLE);
    expect(units).toHaveLength(2);
    expect(units[0].type).toBe('accessory_cabin_data');
    expect(units[0].name).toBe('l2h1.volvo.fh_2024.cabin');
    expect(units[1].name).toBe('.ovr1');
  });

  it('unquotes strings, keeps numbers as text and drops comments', () => {
    const [cab] = parseSii(SAMPLE);
    expect(cab.props.name).toBe('@@cabin_sleeper@@');
    expect(cab.props.price).toBe('15480');
    expect(cab.props.detail_model).toBe('/vehicle/truck/volvo_fh_2024/cabin/sleeper_2024.pmd');
  });

  it('collects array properties, with explicit indices', () => {
    const [cab] = parseSii(SAMPLE);
    expect(cab.props.suitable_for).toEqual(['a', 'b']);
    expect(cab.props.info).toEqual(['first', undefined, 'third']);
  });

  it('keeps a "#" that is inside a quoted string', () => {
    const [u] = parseSii('SiiNunit\n{\nt : n\n{\n\tcolor: "a#b"\n}\n}\n');
    expect(u.props.color).toBe('a#b');
  });

  it('returns no units for an empty file', () => {
    expect(parseSii('SiiNunit\n{\n}\n')).toEqual([]);
  });
});

describe('loadSii', () => {
  /** @param {Record<string,string>} files */
  const reader = (files) => async (/** @type {string} */ p) => files[p.replace(/^\//, '')] ?? null;

  it('expands @include relative to the including file', async () => {
    const files = {
      'def/a/pj.sii': 'SiiNunit\n{\nt : n\n{\n@include "shared.sui"\n\tx: 1\n}\n}\n',
      'def/a/shared.sui': 'name: "N"\nprice: 5\n',
    };
    const [u] = await loadSii(reader(files), 'def/a/pj.sii');
    expect(u.props).toEqual({ name: 'N', price: '5', x: '1' });
  });

  it('resolves absolute includes from the root and nested includes', async () => {
    const files = {
      'def/a/pj.sii': 'SiiNunit\n{\nt : n\n{\n@include "/def/common.sui"\n}\n}\n',
      'def/common.sui': '@include "deep.sui"\nb: 2\n',
      'def/deep.sui': 'a: 1\n',
    };
    const [u] = await loadSii(reader(files), 'def/a/pj.sii');
    expect(u.props).toEqual({ a: '1', b: '2' });
  });

  it('fails with a clear message on a missing include', async () => {
    const files = { 'a.sii': 'SiiNunit\n{\nt : n\n{\n@include "nope.sui"\n}\n}\n' };
    await expect(loadSii(reader(files), 'a.sii')).rejects.toThrow(/nope\.sui/);
  });

  it('fails on a missing file and on include cycles', async () => {
    await expect(loadSii(reader({}), 'x.sii')).rejects.toThrow(/x\.sii/);
    const files = { 'a.sui': '@include "b.sui"\n', 'b.sui': '@include "a.sui"\n' };
    await expect(
      loadSii(reader({ ...files, 'm.sii': '@include "a.sui"\n' }), 'm.sii'),
    ).rejects.toThrow(/ciclo|cycle/i);
  });
});
