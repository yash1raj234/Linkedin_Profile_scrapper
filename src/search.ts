import type { Page } from 'playwright';
import type { Logger as Log } from './types.js';
import { normalizeLinkedInUrl } from './utils.js';

const PROFILE_LINK_SELECTORS = [
    'a[href*="/in/"][data-control-name="search_srp_result"]',
    '.entity-result__title-text a[href*="/in/"]',
    '.app-aware-link[href*="/in/"]',
    'a[href*="/in/"]',
];

export async function extractProfileUrlsFromSearch(page: Page, log: Log): Promise<string[]> {
    await scrollSearchResults(page);

    const urls = await page.evaluate((selectors: string[]) => {
        const found = new Set<string>();
        for (const sel of selectors) {
            document.querySelectorAll<HTMLAnchorElement>(sel).forEach((a) => {
                const href = a.href || a.getAttribute('href') || '';
                if (
                    href.includes('/in/') &&
                    !href.includes('/in/undefined') &&
                    !href.includes('/in/ACoAA') // skip obfuscated
                ) {
                    found.add(href.split('?')[0]!);
                }
            });
        }
        return Array.from(found);
    }, PROFILE_LINK_SELECTORS);

    const normalized = [...new Set(urls.map(normalizeLinkedInUrl))].filter(
        (url) => url.includes('/in/') && url.length > 35,
    );

    log.info(`Found ${normalized.length} profile URLs on search page`);
    return normalized;
}

async function scrollSearchResults(page: Page): Promise<void> {
    await page.evaluate(async () => {
        await new Promise<void>((resolve) => {
            let totalHeight = 0;
            const distance = 500;
            const timer = setInterval(() => {
                window.scrollBy(0, distance);
                totalHeight += distance;
                if (totalHeight >= document.body.scrollHeight || totalHeight > 8000) {
                    clearInterval(timer);
                    resolve();
                }
            }, 250);
        });
    });
    await page.waitForTimeout(1500);
}

export async function isLoginWall(page: Page): Promise<boolean> {
    const url = page.url();
    if (
        url.includes('/login') ||
        url.includes('/authwall') ||
        url.includes('/checkpoint/challenge') ||
        url.includes('/uas/login') ||
        url.includes('/signup')
    ) return true;

    // LinkedIn can show an inline auth gate on the profile URL itself
    // (modal/overlay without a redirect) — check visible body text
    const bodyText = await page
        .$eval('body', (el) => el.innerText?.toLowerCase() ?? '')
        .catch(() => '');

    return (
        bodyText.includes('sign in to view') ||
        bodyText.includes('join to view') ||
        bodyText.includes('join now to see') ||
        bodyText.includes('join linkedin') ||
        bodyText.includes('sign in to access')
    );
}

export async function isRateLimited(page: Page): Promise<boolean> {
    const url = page.url();
    if (url.includes('429') || url.includes('blocked') || url.includes('error')) return false;

    const bodyText = await page
        .$eval('body', (el) => el.innerText?.toLowerCase() ?? '')
        .catch(() => '');

    return (
        bodyText.includes('too many requests') ||
        bodyText.includes('rate limited') ||
        bodyText.includes('temporarily restricted') ||
        bodyText.includes('unusual activity from your account')
    );
}
