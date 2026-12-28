import net from 'node:net';
import type { Request } from 'express';
import {
  normalizeCountryToRegionCode,
  resolveRegionProfile,
  type RegionCode,
  type RegionProfile,
} from './regionFilter.ts';

export interface GeoDetectionResult {
  countryCode: string | null;
  regionCode: RegionCode;
  countryName: string;
  city: string | null;
  source: 'header' | 'ip_api' | 'private' | 'unknown';
  ipMasked: string | null;
  detectedAt: number;
  profile: RegionProfile;
}

interface CacheEntry {
  countryCode: string;
  countryName: string;
  city: string | null;
  expiresAt: number;
}

const GEO_CACHE_TTL_MS = 10 * 60 * 1000;
const GEO_CACHE_MAX = 500;
const geoCache = new Map<string, CacheEntry>();

const PROXY_COUNTRY_HEADERS = [
  'x-appengine-country',
  'cf-ipcountry',
  'x-vercel-ip-country',
  'x-country-code',
  'x-geo-country',
  'fastly-client-country-code',
] as const;

function cleanCountryHeader(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const code = raw.split(',')[0]?.trim().toUpperCase() ?? '';
  if (!/^[A-Z]{2}$/.test(code)) return null;
  if (code === 'XX' || code === 'T1' || code === 'ZZ') return null;
  return code;
}

function normalizeIp(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('::ffff:')) {
    return trimmed.slice(7);
  }
  if (trimmed.startsWith('[') && trimmed.includes(']')) {
    return trimmed.slice(1, trimmed.indexOf(']'));
  }
  return trimmed;
}

export function isPublicIp(ip: string): boolean {
  const family = net.isIP(ip);
  if (family === 4) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
    if (a >= 224) return false;
    return true;
  }
  if (family === 6) {
    const low = ip.toLowerCase();
    if (low === '::' || low === '::1') return false;
    if (low.startsWith('fc') || low.startsWith('fd')) return false;
    if (low.startsWith('fe80:')) return false;
    if (low.startsWith('ff')) return false;
    return true;
  }
  return false;
}

function maskIp(ip: string | null): string | null {
  if (!ip) return null;
  if (net.isIP(ip) === 4) {
    const p = ip.split('.');
    return `${p[0]}.${p[1]}.x.x`;
  }
  if (net.isIP(ip) === 6) {
    const p = ip.split(':');
    return `${p.slice(0, 2).join(':')}:*`;
  }
  return null;
}

function extractClientPublicIp(req: Request): string | null {
  const xff = req.headers['x-forwarded-for'];
  const candidates: string[] = [];
  if (typeof xff === 'string') {
    for (const part of xff.split(',')) {
      candidates.push(normalizeIp(part));
    }
  } else if (Array.isArray(xff)) {
    for (const item of xff) {
      for (const part of item.split(',')) {
        candidates.push(normalizeIp(part));
      }
    }
  }
  const realIp = req.headers['x-real-ip'];
  if (typeof realIp === 'string') {
    candidates.push(normalizeIp(realIp));
  }
  if (typeof req.socket?.remoteAddress === 'string') {
    candidates.push(normalizeIp(req.socket.remoteAddress));
  }
  for (const ip of candidates) {
    if (ip && isPublicIp(ip)) return ip;
  }
  return null;
}

export function getHeaderCountryCode(req: Request): string | null {
  for (const h of PROXY_COUNTRY_HEADERS) {
    const code = cleanCountryHeader(req.headers[h]);
    if (code) return code;
  }
  return null;
}

function rememberGeo(ip: string, entry: CacheEntry) {
  if (geoCache.size >= GEO_CACHE_MAX) {
    const firstKey = geoCache.keys().next().value;
    if (firstKey) geoCache.delete(firstKey);
  }
  geoCache.set(ip, entry);
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 3500): Promise<Record<string, unknown> | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      signal: ctrl.signal,
      headers: { Accept: 'application/json' },
    });
    if (!resp.ok) return null;
    const data = await resp.json();
    return data && typeof data === 'object' ? (data as Record<string, unknown>) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function detectRequestGeo(req: Request): Promise<GeoDetectionResult> {
  const now = Date.now();
  const headerCode = getHeaderCountryCode(req);
  const publicIp = extractClientPublicIp(req);

  if (headerCode) {
    const regionCode = normalizeCountryToRegionCode(headerCode);
    const profile = resolveRegionProfile(regionCode);
    return {
      countryCode: headerCode,
      regionCode,
      countryName: profile.code === 'GLOBAL' ? headerCode : profile.nameEn,
      city: null,
      source: 'header',
      ipMasked: maskIp(publicIp),
      detectedAt: now,
      profile,
    };
  }

  if (!publicIp) {
    const profile = resolveRegionProfile('GLOBAL');
    return {
      countryCode: null,
      regionCode: 'GLOBAL',
      countryName: 'Local / Preview',
      city: null,
      source: 'private',
      ipMasked: null,
      detectedAt: now,
      profile,
    };
  }

  const cached = geoCache.get(publicIp);
  if (cached && cached.expiresAt > now) {
    const regionCode = normalizeCountryToRegionCode(cached.countryCode);
    return {
      countryCode: cached.countryCode,
      regionCode,
      countryName: cached.countryName,
      city: cached.city,
      source: 'ip_api',
      ipMasked: maskIp(publicIp),
      detectedAt: now,
      profile: resolveRegionProfile(regionCode),
    };
  }

  const encodedIp = encodeURIComponent(publicIp);
  const primary = await fetchJsonWithTimeout(`https://ipwho.is/${encodedIp}`);
  if (primary && primary.success !== false && typeof primary.country_code === 'string') {
    const cc = cleanCountryHeader(primary.country_code);
    if (cc) {
      const countryName = typeof primary.country === 'string' && primary.country.trim()
        ? primary.country.trim()
        : resolveRegionProfile(cc).nameEn;
      const city = typeof primary.city === 'string' && primary.city.trim() ? primary.city.trim() : null;
      rememberGeo(publicIp, { countryCode: cc, countryName, city, expiresAt: now + GEO_CACHE_TTL_MS });
      const regionCode = normalizeCountryToRegionCode(cc);
      return {
        countryCode: cc,
        regionCode,
        countryName,
        city,
        source: 'ip_api',
        ipMasked: maskIp(publicIp),
        detectedAt: now,
        profile: resolveRegionProfile(regionCode),
      };
    }
  }

  const fallback = await fetchJsonWithTimeout(`https://get.geojs.io/v1/ip/country/${encodedIp}.json`);
  if (fallback && typeof fallback.country === 'string') {
    const cc = cleanCountryHeader(fallback.country);
    if (cc) {
      const countryName = typeof fallback.name === 'string' && fallback.name.trim()
        ? fallback.name.trim()
        : resolveRegionProfile(cc).nameEn;
      rememberGeo(publicIp, { countryCode: cc, countryName, city: null, expiresAt: now + GEO_CACHE_TTL_MS });
      const regionCode = normalizeCountryToRegionCode(cc);
      return {
        countryCode: cc,
        regionCode,
        countryName,
        city: null,
        source: 'ip_api',
        ipMasked: maskIp(publicIp),
        detectedAt: now,
        profile: resolveRegionProfile(regionCode),
      };
    }
  }

  const profile = resolveRegionProfile('GLOBAL');
  return {
    countryCode: null,
    regionCode: 'GLOBAL',
    countryName: 'Unknown',
    city: null,
    source: 'unknown',
    ipMasked: maskIp(publicIp),
    detectedAt: now,
    profile,
  };
}
