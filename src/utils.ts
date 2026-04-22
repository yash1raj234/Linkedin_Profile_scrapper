import type { Logger as Log } from './types.js';

export const USER_AGENTS = [
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36',
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_4_1) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4.1 Safari/605.1.15',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:125.0) Gecko/20100101 Firefox/125.0',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:125.0) Gecko/20100101 Firefox/125.0',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36 Edg/124.0.0.0',
];

export function getRandomUserAgent(): string {
    return USER_AGENTS[Math.floor(Math.random() * USER_AGENTS.length)]!;
}

export function randomDelay(minMs: number, maxMs: number): Promise<void> {
    const delay = Math.floor(Math.random() * (maxMs - minMs + 1)) + minMs;
    return new Promise((resolve) => setTimeout(resolve, delay));
}

export async function safeExtract<T>(
    fn: () => Promise<T>,
    defaultValue: T,
    sectionName: string,
    log: Log,
): Promise<T> {
    try {
        return await fn();
    } catch (err) {
        log.warning(`[${sectionName}] extraction failed: ${(err as Error).message}`);
        return defaultValue;
    }
}

export function normalizeLinkedInUrl(url: string): string {
    const trimmed = url.trim();
    const base = trimmed.startsWith('http')
        ? trimmed
        : trimmed.startsWith('/in/')
          ? `https://www.linkedin.com${trimmed}`
          : trimmed;
    // Strip query params and trailing slashes, force www subdomain
    return base
        .split('?')[0]!
        .replace(/\/$/, '')
        .replace('linkedin.com', 'www.linkedin.com')
        .replace('www.www.linkedin.com', 'www.linkedin.com');
}

export function extractCountry(location: string): string {
    if (!location) return '';
    const parts = location.split(',').map((p) => p.trim());
    return parts[parts.length - 1] ?? '';
}

export function parseWorkDates(raw: string): { start: string; end: string; duration: string } {
    const cleaned = raw.replace(/\s+/g, ' ').trim();
    const dashParts = cleaned.split('–').map((p) => p.trim());
    if (dashParts.length === 2) {
        const start = dashParts[0] ?? '';
        const endAndDuration = (dashParts[1] ?? '').split('·').map((p) => p.trim());
        return {
            start,
            end: endAndDuration[0] ?? '',
            duration: endAndDuration[1] ?? '',
        };
    }
    const dotParts = cleaned.split('·').map((p) => p.trim());
    return { start: dotParts[0] ?? '', end: '', duration: dotParts[1] ?? '' };
}

export function buildLinkedInSearchUrl(query: string, page = 1): string {
    const params = new URLSearchParams({
        keywords: query,
        origin: 'GLOBAL_SEARCH_HEADER',
    });
    if (page > 1) params.set('page', String(page));
    return `https://www.linkedin.com/search/results/people/?${params.toString()}`;
}
