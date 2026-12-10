// test/geocode.test.ts — Nominatim 客户端（mock fetch，不打真实请求）
import { describe, expect, it, vi } from 'vitest';
import {
  buildSearchUrl,
  geocodeAddress,
  parseGeocodeResponse,
} from '../lib/geocode';
import { __clearMemoryCache } from '../lib/cache';

// geocode 模块内部用 cache；测试前清内存缓存，避免互相干扰。
function clearAll() {
  __clearMemoryCache();
}

describe('buildSearchUrl', () => {
  it('指向 Nominatim，加拿大限定、单条结果', () => {
    const url = buildSearchUrl('121 Wolf Hollow Terrace SE, Calgary');
    expect(url).toContain('nominatim.openstreetmap.org/search');
    expect(url).toContain('format=jsonv2');
    expect(url).toContain('countrycodes=ca');
    expect(url).toContain('limit=1');
  });
});

describe('parseGeocodeResponse', () => {
  it('门牌号级：addresstype=house_number', () => {
    const r = parseGeocodeResponse([
      {
        lat: '51.0',
        lon: '-114.0',
        display_name: '1 Main St, Calgary',
        addresstype: 'house_number',
        osm_type: 'way',
      },
    ]);
    expect(r?.quality).toBe('house');
    expect(r?.lat).toBe(51);
  });

  it('街道级：addresstype=residential（2026-12-09 实测 Wolf Willow 情况）', () => {
    const r = parseGeocodeResponse([
      {
        lat: '50.8735301',
        lon: '-113.9984626',
        display_name: 'Wolf Hollow Rise SE, Wolf Willow, Calgary',
        addresstype: 'residential',
        osm_type: 'way',
      },
    ]);
    expect(r?.quality).toBe('street');
    expect(r?.addressType).toBe('residential');
  });

  it('社区级：addresstype=suburb', () => {
    const r = parseGeocodeResponse([
      {
        lat: '50.8705314',
        lon: '-114.0765231',
        display_name: 'Yorkville, Calgary, Alberta, Canada',
        addresstype: 'suburb',
        osm_type: 'relation',
      },
    ]);
    expect(r?.quality).toBe('area');
  });

  it('空结果返回 null', () => {
    expect(parseGeocodeResponse([])).toBeNull();
    expect(parseGeocodeResponse(null)).toBeNull();
  });
});

describe('geocodeAddress（mock fetch）', () => {
  it('首次请求 fetch，第二次命中缓存不再请求', async () => {
    clearAll();
    const fetchFn = vi.fn(async () => {
      return {
        ok: true,
        json: async () => [
          {
            lat: '50.8725564',
            lon: '-113.9983188',
            display_name: 'Wolf Hollow Terrace SE, Calgary',
            addresstype: 'residential',
            osm_type: 'way',
          },
        ],
      } as unknown as Response;
    });
    const first = await geocodeAddress('121 Wolf Hollow Terrace SE, Calgary', {
      minIntervalMs: 0,
      fetchFn: fetchFn as unknown as typeof fetch,
    });
    expect(first?.quality).toBe('street');
    const second = await geocodeAddress(
      '121 Wolf Hollow Terrace SE, Calgary',
      {
        minIntervalMs: 0,
        fetchFn: fetchFn as unknown as typeof fetch,
      },
    );
    expect(second).toEqual(first);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('空查询不请求', async () => {
    clearAll();
    const fetchFn = vi.fn();
    expect(
      await geocodeAddress('   ', {
        minIntervalMs: 0,
        fetchFn: fetchFn as unknown as typeof fetch,
      }),
    ).toBeNull();
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('查不到返回 null', async () => {
    clearAll();
    const fetchFn = vi.fn(async () => {
      return { ok: true, json: async () => [] } as unknown as Response;
    });
    const r = await geocodeAddress('不存在的地址 xyz', {
      minIntervalMs: 0,
      fetchFn: fetchFn as unknown as typeof fetch,
    });
    expect(r).toBeNull();
  });
});
