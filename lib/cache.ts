// lib/cache.ts — localStorage 键值缓存（SSR 安全：无 window 时退化为内存缓存）。
// 用途：Nominatim 地理编码结果、Overpass 建筑查询结果。遵守上游用量政策：
// 少请求、带缓存、带节流（节流逻辑在各模块里）。

export interface CacheEntry<T> {
  v: T;
  /** 写入时间戳（ms） */
  ts: number;
}

const memory = new Map<string, string>();

function storage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function readRaw(key: string): string | null {
  const s = storage();
  if (s) {
    try {
      return s.getItem(key);
    } catch {
      return memory.get(key) ?? null;
    }
  }
  return memory.get(key) ?? null;
}

function writeRaw(key: string, raw: string): void {
  const s = storage();
  if (s) {
    try {
      s.setItem(key, raw);
      return;
    } catch {
      // localStorage 满了/不可用：退化到内存
    }
  }
  memory.set(key, raw);
}

/** 读缓存；过期（ttlDays）返回 null。key 应包含版本号前缀。 */
export function getCached<T>(key: string, ttlDays: number): T | null {
  const raw = readRaw(key);
  if (!raw) return null;
  try {
    const entry = JSON.parse(raw) as CacheEntry<T>;
    if (typeof entry.ts !== 'number') return null;
    if (Date.now() - entry.ts > ttlDays * 86400000) return null;
    return entry.v;
  } catch {
    return null;
  }
}

/** 写缓存（带时间戳）。 */
export function setCached<T>(key: string, value: T): void {
  const entry: CacheEntry<T> = { v: value, ts: Date.now() };
  try {
    writeRaw(key, JSON.stringify(entry));
  } catch {
    /* 序列化失败时静默跳过 */
  }
}

/** 供测试清理内存缓存。 */
export function __clearMemoryCache(): void {
  memory.clear();
}
