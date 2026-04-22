import { setTimeout } from 'node:timers/promises';
import { Actor } from 'apify';
import { Log } from '@apify/log';
import { PlaywrightCrawler } from '@crawlee/playwright';
import { firefox } from 'playwright';
import type { Input } from './types.js';
import { createRouter } from './routes.js';
import { normalizeLinkedInUrl, buildLinkedInSearchUrl } from './utils.js';

const log = new Log({ prefix: 'LinkedInScraper' });

await Actor.init();

Actor.on('aborting', async () => {
    await setTimeout(1_000);
    await Actor.exit();
});

try {
    const input = await Actor.getInput<Input>();

    if (!input) throw new Error('No input provided. Supply profileUrls or searchQuery.');
    if (!input.profileUrls?.length && !input.searchQuery) {
        throw new Error('Either "profileUrls" or "searchQuery" must be provided.');
    }

    const maxResults = input.maxResults ?? 50;
    const effectiveInput: Input = {
        ...input,
        maxResults,
        includeContactInfo: input.includeContactInfo ?? true,
        includeWorkHistory: input.includeWorkHistory ?? true,
        includeEducation: input.includeEducation ?? true,
        includeSkills: input.includeSkills ?? true,
    };

    const counter = { profiles: 0 };

    let proxyConfiguration;
    if (effectiveInput.proxyConfiguration?.useApifyProxy) {
        proxyConfiguration = await Actor.createProxyConfiguration({
            groups: effectiveInput.proxyConfiguration.apifyProxyGroups,
            countryCode: effectiveInput.proxyConfiguration.apifyProxyCountry,
        });
    }

    // ── Seed requests ────────────────────────────────────────────────────────
    const startRequests: { url: string; label: string; userData: Record<string, unknown> }[] = [];

    if (effectiveInput.profileUrls?.length) {
        log.info(`Seeding ${effectiveInput.profileUrls.length} profile URL(s)`);
        for (const rawUrl of effectiveInput.profileUrls) {
            const url = normalizeLinkedInUrl(rawUrl);
            startRequests.push({ url, label: 'PROFILE', userData: { label: 'PROFILE' } });
        }
    } else if (effectiveInput.searchQuery) {
        const searchUrl = buildLinkedInSearchUrl(effectiveInput.searchQuery, 1);
        log.info(`Seeding search: "${effectiveInput.searchQuery}"`);
        startRequests.push({
            url: searchUrl,
            label: 'SEARCH',
            userData: { label: 'SEARCH', searchPage: 1, totalCollected: 0 },
        });
    }

    // ── Crawler ──────────────────────────────────────────────────────────────
    const router = createRouter(effectiveInput, counter);

    const crawler = new PlaywrightCrawler({
        requestHandler: router,
        proxyConfiguration,

        minConcurrency: 1,
        maxConcurrency: 1,
        maxRequestsPerCrawl: Math.max(maxResults * 4, 200),
        requestHandlerTimeoutSecs: 120,
        navigationTimeoutSecs: 60,
        maxRequestRetries: 3,

        browserPoolOptions: {
            useFingerprints: true,
        },

        // Firefox: detected far less by LinkedIn than Chrome
        launchContext: {
            launcher: firefox,
            launchOptions: {
                headless: true,
            },
        },

        // Wait for full network quiet + randomised human pause on every navigation
        postNavigationHooks: [
            async ({ page, request, log: hookLog }) => {
                try {
                    await page.waitForLoadState('networkidle', { timeout: 15_000 });
                } catch {
                    // networkidle timeout is non-fatal — page may still have content
                    hookLog.debug(`networkidle timeout on ${request.url} — continuing`);
                }
                // Small jitter so requests don't land at a fixed cadence
                await page.waitForTimeout(Math.random() * 1500 + 500);
            },
        ],

        preNavigationHooks: [
            async ({ page, request }) => {
                await page.setExtraHTTPHeaders({
                    'Accept-Language': 'en-US,en;q=0.9',
                    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
                    'Cache-Control': 'no-cache',
                    'Pragma': 'no-cache',
                });

                await page.setViewportSize({
                    width: 1280 + Math.floor(Math.random() * 200),
                    height: 720 + Math.floor(Math.random() * 200),
                });

                if (effectiveInput.sessionCookies?.length) {
                    const validCookies = effectiveInput.sessionCookies.filter(
                        (c) => c.name && c.value && c.domain,
                    );
                    if (validCookies.length) {
                        await page.context().addCookies(
                            validCookies.map((c) => ({
                                name: c.name,
                                value: c.value,
                                // Normalise: browsers sometimes export .www.linkedin.com
                                // but LinkedIn's actual cookie domain is .linkedin.com
                                domain: c.domain.replace(/^\.?www\./, '.'),
                                path: c.path ?? '/',
                            })),
                        );
                    }
                }

                log.debug(`→ ${request.url}`);
            },
        ],

        failedRequestHandler({ request, error }) {
            log.error(`[FAILED] ${request.url} — ${(error as Error).message}`);
        },
    });

    log.info(`Starting (maxResults: ${maxResults}, browser: firefox)`);
    await crawler.run(startRequests);
    log.info(`Done. Profiles collected: ${counter.profiles}`);
} catch (err) {
    log.error(`Actor failed: ${(err as Error).message}`);
    process.exitCode = 1;
} finally {
    await Actor.exit();
}
