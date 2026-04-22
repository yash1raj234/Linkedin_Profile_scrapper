import { createPlaywrightRouter } from '@crawlee/playwright';
import { Actor } from 'apify';
import type { Input, SearchRequestData } from './types.js';
import { scrapeProfile } from './scraper.js';
import { extractProfileUrlsFromSearch, isLoginWall, isRateLimited } from './search.js';
import { randomDelay, buildLinkedInSearchUrl } from './utils.js';

const MIN_DELAY_MS = 3_000;
const MAX_DELAY_MS = 7_000;
const RATE_LIMIT_WAIT_MS = 10_000;
const RATE_LIMIT_JITTER_MS = 5_000;

export function createRouter(
    input: Input,
    counter: { profiles: number },
) {
    const router = createPlaywrightRouter();

    // ── Profile page handler ──────────────────────────────────────────────────
    router.addHandler('PROFILE', async ({ request, page, log }) => {
        if (counter.profiles >= input.maxResults) {
            log.info(`Reached maxResults (${input.maxResults}). Skipping ${request.url}`);
            return;
        }

        // ── Diagnostics — logged every run, snapshot saved on first profile ────
        const actualUrl = page.url();
        const pageTitle = await page.title().catch(() => '');
        log.info(`Page loaded | url="${actualUrl}" | title="${pageTitle}"`);

        // Grab h1 + first 600 chars of visible text so we can debug selector issues
        const bodySnippet = await page
            .$eval('body', (el) => el.innerText?.replace(/\s+/g, ' ').trim().substring(0, 600) ?? '')
            .catch(() => '');
        const h1Text = await page.$eval('h1', (el) => el.textContent?.trim() ?? '').catch(() => 'NOT FOUND');
        log.info(`h1="${h1Text}" | body snippet: ${bodySnippet}`);

        // Save screenshot + HTML to KV store for the first profile only
        if (counter.profiles === 0) {
            try {
                const screenshot = await page.screenshot({ type: 'png', fullPage: false });
                await Actor.setValue('debug-screenshot', screenshot, { contentType: 'image/png' });
                const html = await page.content();
                await Actor.setValue('debug-html', html, { contentType: 'text/html' });
                log.info('Debug snapshot saved → key-value store: debug-screenshot, debug-html');
            } catch (e) {
                log.warning(`Debug snapshot failed: ${(e as Error).message}`);
            }
        }
        // ─────────────────────────────────────────────────────────────────────

        if (await isLoginWall(page)) {
            log.warning(`Auth wall detected on ${actualUrl}. Check sessionCookies in input.`);
            return;
        }

        if (await isRateLimited(page)) {
            log.warning(`Rate limited. Waiting ${RATE_LIMIT_WAIT_MS / 1000}s before retry.`);
            await randomDelay(RATE_LIMIT_WAIT_MS, RATE_LIMIT_WAIT_MS + RATE_LIMIT_JITTER_MS);
            throw new Error('Rate limited — retrying');
        }

        const profileData = await scrapeProfile(page, request.url, input, log);
        if (profileData) {
            await Actor.pushData(profileData);
            counter.profiles++;
            log.info(`Progress: ${counter.profiles}/${input.maxResults} profiles collected`);
        }

        await randomDelay(MIN_DELAY_MS, MAX_DELAY_MS);
    });

    // ── Search results handler ────────────────────────────────────────────────
    router.addHandler('SEARCH', async ({ request, page, log, addRequests }) => {
        const actualUrl = page.url();
        log.info(`Search page loaded | url="${actualUrl}" | title="${await page.title().catch(() => '')}"`);

        if (await isLoginWall(page)) {
            log.warning('Auth wall on search page. Provide sessionCookies to continue.');
            return;
        }

        if (await isRateLimited(page)) {
            log.warning(`Rate limited on search. Waiting ${RATE_LIMIT_WAIT_MS / 1000}s.`);
            await randomDelay(RATE_LIMIT_WAIT_MS, RATE_LIMIT_WAIT_MS + RATE_LIMIT_JITTER_MS);
            throw new Error('Rate limited on search — retrying');
        }

        const userData = request.userData as SearchRequestData;
        const profileUrls = await extractProfileUrlsFromSearch(page, log);

        const toAdd = profileUrls.slice(0, input.maxResults - counter.profiles);
        if (toAdd.length) {
            await addRequests(
                toAdd.map((url) => ({
                    url,
                    label: 'PROFILE',
                    uniqueKey: url,
                    userData: { label: 'PROFILE' },
                })),
            );
            log.info(`Enqueued ${toAdd.length} profile URLs from search page ${userData.searchPage}`);
        }

        const totalQueued = userData.totalCollected + profileUrls.length;
        const nextPage = userData.searchPage + 1;
        if (totalQueued < input.maxResults && nextPage <= 10 && input.searchQuery) {
            const nextUrl = buildLinkedInSearchUrl(input.searchQuery, nextPage);
            await addRequests([
                {
                    url: nextUrl,
                    label: 'SEARCH',
                    userData: {
                        label: 'SEARCH',
                        searchPage: nextPage,
                        totalCollected: totalQueued,
                    } satisfies SearchRequestData,
                },
            ]);
            log.info(`Enqueued search page ${nextPage}`);
        }

        await randomDelay(MIN_DELAY_MS, MAX_DELAY_MS);
    });

    // ── Fallback handler ──────────────────────────────────────────────────────
    router.addDefaultHandler(async ({ request, log }) => {
        log.warning(`No handler matched for: ${request.url} — skipping`);
    });

    return router;
}
