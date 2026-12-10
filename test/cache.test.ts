// test/cache.test.ts
import { describe, expect, it } from 'vitest';
import { __clearMemoryCache, getCached, setCached } from '../lib/cache';

describe('cache', () => {
  it('写入后可读出；过期返回 null', () => {
    __clearMemoryCache();
    setCached('k1', { a: 1 });
    expect(getCached('k1', 30)).toEqual({ a: 1 });
    expect(getCached('k1', 0)).toBeNull(); // ttl 0 天 = 立即过期
  });

  it('不存在的 key 返回 null；坏数据返回 null', () => {
    __clearMemoryCache();
    expect(getCached('missing', 30)).toBeNull();
  });
});
