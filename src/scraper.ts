import type { Page } from 'playwright';
import type { Logger as Log } from './types.js';
import { load } from 'cheerio';
import type { Input, ContactInfo, WorkExperience, Education, Certification, ProfileData } from './types.js';
import { safeExtract, extractCountry, parseWorkDates } from './utils.js';

// ─── Scroll to trigger lazy-loaded sections ───────────────────────────────────

async function scrollToLoadAllSections(page: Page): Promise<void> {
    await page.evaluate(async () => {
        await new Promise<void>((resolve) => {
            let pos = 0;
            const step = 700;
            const timer = setInterval(() => {
                window.scrollBy(0, step);
                pos += step;
                if (pos >= document.body.scrollHeight || pos > 25_000) {
                    clearInterval(timer);
                    resolve();
                }
            }, 300);
        });
    });
    await page.waitForTimeout(1500);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(500);
}

// ─── Expand "Show more" / "Show all" buttons ─────────────────────────────────

async function expandSections(page: Page): Promise<void> {
    const selectors = [
        'button[aria-label*="Show all experiences" i]',
        'button[aria-label*="Show all education" i]',
        'button[aria-label*="Show all skills" i]',
        'button[aria-label*="Show all licenses" i]',
        'button[aria-label*="Show more" i]',
        '.pvs-list__footer-wrapper button',
    ];
    for (const sel of selectors) {
        for (const btn of await page.$$(sel)) {
            await btn.click().catch(() => {});
            await page.waitForTimeout(350);
        }
    }
}

// ─── Basic top-card info ──────────────────────────────────────────────────────

async function extractBasicInfo(page: Page, log: Log) {
    return safeExtract(
        async () => {
            const $ = load(await page.content());

            // LinkedIn 2024-2025: h1 carries multiple utility classes
            const name =
                $('h1.inline.t-24.v-align-middle.break-words').first().text().trim() ||
                $('h1[class*="text-heading-xlarge"]').first().text().trim() ||
                $('h1').first().text().trim();

            // Headline lives inside .pv-text-details__left-panel
            const headline =
                $('.pv-text-details__left-panel div.text-body-medium.break-words').first().text().trim() ||
                $('div.text-body-medium.break-words').first().text().trim() ||
                $('[data-field="headline"]').first().text().trim();

            // Location is the small-text span inside the left-panel
            const location =
                $('.pv-text-details__left-panel span.text-body-small.inline.t-black--light.break-words')
                    .first()
                    .text()
                    .trim() ||
                $('span.text-body-small.inline.t-black--light.break-words').first().text().trim();

            // Profile picture
            const profilePicture =
                $('img.pv-top-card-profile-picture__image--show').attr('src') ||
                $('.pv-top-card__photo img').first().attr('src') ||
                $('img[class*="profile-photo-edit__preview"]').first().attr('src') ||
                $('img[class*="profile-picture"]').first().attr('src') ||
                '';

            // Connections and followers are bold numbers inside .pv-top-card--list-bullet
            let connectionsCount = '';
            let followersCount = '';
            $('.pv-top-card--list-bullet span.t-bold, ul.pv-top-card--list-bullet span.t-bold').each((_, el) => {
                const parentText = $(el).parent().text().toLowerCase();
                if (parentText.includes('connection') && !connectionsCount) {
                    connectionsCount = $(el).text().trim();
                }
                if (parentText.includes('follower') && !followersCount) {
                    followersCount = $(el).text().trim();
                }
            });

            return { name, headline, location, profilePicture, connectionsCount, followersCount };
        },
        { name: '', headline: '', location: '', profilePicture: '', connectionsCount: '', followersCount: '' },
        'basic_info',
        log,
    );
}

// ─── About section ───────────────────────────────────────────────────────────

async function extractAbout(page: Page, log: Log): Promise<string> {
    return safeExtract(
        async () => {
            // Try Playwright direct selectors first (faster, avoids full HTML parse)
            const playwrightSelectors = [
                'div.display-flex.ph5.pv3 div.pv-shared-text-with-see-more span[aria-hidden="true"]',
                '#about ~ div .pv-shared-text-with-see-more span[aria-hidden="true"]',
                '#about ~ div span[aria-hidden="true"]',
                '#about + div span[aria-hidden="true"]',
                'section:has(#about) span[aria-hidden="true"]',
            ];

            for (const sel of playwrightSelectors) {
                const t = await page.$eval(sel, (el) => el.textContent?.trim() ?? '').catch(() => '');
                if (t.length > 10) return t;
            }

            // Cheerio fallback
            const $ = load(await page.content());
            return (
                $('div.display-flex.ph5.pv3').find('span[aria-hidden="true"]').first().text().trim() ||
                $('#about').closest('section').find('span[aria-hidden="true"]').first().text().trim()
            );
        },
        '',
        'about',
        log,
    );
}

// ─── Contact info modal ───────────────────────────────────────────────────────

async function extractContactInfo(page: Page, log: Log): Promise<ContactInfo> {
    const empty: ContactInfo = { email: null, phone: null, website: null, twitter: null };
    return safeExtract(
        async () => {
            const btn = await page.$(
                'a[href*="contact-info"], button[aria-label*="contact info" i], .pv-top-card__contact-info',
            );
            if (!btn) return empty;

            await btn.click();
            await page
                .waitForSelector('.pv-contact-info__ci-container, .artdeco-modal__content', { timeout: 6000 })
                .catch(() => {});
            await page.waitForTimeout(800);

            const $ = load(await page.content());

            const emailHref = $('a[href^="mailto:"]').first().attr('href');
            const email = emailHref ? emailHref.replace('mailto:', '') : null;

            const phone =
                $('section.pv-contact-info__contact-type')
                    .filter((_, el) => $(el).find('.ci-phone, [data-section="phone"]').length > 0)
                    .find('span.t-14')
                    .first()
                    .text()
                    .trim() || null;

            const website =
                $('section.pv-contact-info__contact-type')
                    .filter((_, el) => $(el).find('.ci-websites, [data-section="websites"]').length > 0)
                    .find('a')
                    .first()
                    .attr('href') || null;

            const twitter =
                $('section.pv-contact-info__contact-type')
                    .filter((_, el) => $(el).find('.ci-twitter, [data-section="twitter"]').length > 0)
                    .find('a')
                    .first()
                    .text()
                    .trim() || null;

            await page.keyboard.press('Escape').catch(() => {});
            await page.waitForTimeout(400);

            return { email, phone, website, twitter };
        },
        empty,
        'contact_info',
        log,
    );
}

// ─── Work experience ──────────────────────────────────────────────────────────

async function extractWorkExperience(page: Page, log: Log): Promise<WorkExperience[]> {
    return safeExtract(
        async () => {
            const $ = load(await page.content());
            const section = $('section').filter((_, el) => $(el).find('#experience').length > 0).first();
            if (!section.length) return [];

            const items: WorkExperience[] = [];

            section.find('li.artdeco-list__item').each((_, li) => {
                const $li = $(li);

                // pvs-entity__caption-wrapper holds dates AND location as separate spans
                const captions = $li
                    .find('span.pvs-entity__caption-wrapper[aria-hidden="true"]')
                    .toArray()
                    .map((el) => $(el).text().replace(/\s+/g, ' ').trim())
                    .filter(Boolean);

                // Distinguish: dates contain year + dash or duration words; location has commas/words
                const dateRaw =
                    captions.find((t) => /\d{4}/.test(t) && (t.includes('–') || /\d+\s*(yr|mo)/i.test(t))) ?? '';
                const captionLocation =
                    captions.find(
                        (t) =>
                            !(/\d{4}/.test(t) && t.includes('–')) &&
                            (t.includes(',') || /\b(remote|hybrid|on-site|onsite)\b/i.test(t)),
                    ) ?? '';

                // Non-caption spans carry title and company name
                const mainTexts = $li
                    .find('span[aria-hidden="true"]:not(.pvs-entity__caption-wrapper)')
                    .toArray()
                    .map((el) => $(el).text().replace(/\s+/g, ' ').trim())
                    .filter(Boolean);

                if (!mainTexts.length) return;

                const { start, end, duration } = parseWorkDates(dateRaw);
                const hasNestedList = $li.find('ul li').length > 1;

                if (hasNestedList) {
                    // Multiple roles at same company
                    const company = mainTexts[0] ?? '';
                    $li.find('ul li').each((_, innerLi) => {
                        const $inner = $(innerLi);

                        const innerCaptions = $inner
                            .find('span.pvs-entity__caption-wrapper[aria-hidden="true"]')
                            .toArray()
                            .map((el) => $(el).text().replace(/\s+/g, ' ').trim())
                            .filter(Boolean);

                        const innerDateRaw =
                            innerCaptions.find((t) => /\d{4}/.test(t) && (t.includes('–') || /\d+\s*(yr|mo)/i.test(t))) ?? '';
                        const innerLocation =
                            innerCaptions.find(
                                (t) => !(/\d{4}/.test(t) && t.includes('–')) && (t.includes(',') || /\b(remote|hybrid)\b/i.test(t)),
                            ) ?? '';

                        const innerMain = $inner
                            .find('span[aria-hidden="true"]:not(.pvs-entity__caption-wrapper)')
                            .toArray()
                            .map((el) => $(el).text().replace(/\s+/g, ' ').trim())
                            .filter(Boolean);

                        const title = innerMain[0] ?? '';
                        if (!title) return;

                        const { start: s, end: e, duration: d } = parseWorkDates(innerDateRaw);
                        const description = innerMain.slice(2).join(' ');

                        items.push({
                            title,
                            company,
                            location: innerLocation,
                            start_date: s,
                            end_date: e || 'Present',
                            duration: d,
                            description,
                        });
                    });
                } else {
                    const title = mainTexts[0] ?? '';
                    if (!title) return;

                    // Company line often has "Company · Full-time" format
                    const companyRaw = mainTexts[1] ?? '';
                    const company = companyRaw.split('·')[0]?.trim() ?? companyRaw;
                    const description = mainTexts.slice(2).join(' ');

                    items.push({
                        title,
                        company,
                        location: captionLocation,
                        start_date: start,
                        end_date: end || 'Present',
                        duration,
                        description,
                    });
                }
            });

            return items;
        },
        [],
        'work_experience',
        log,
    );
}

// ─── Education ────────────────────────────────────────────────────────────────

async function extractEducation(page: Page, log: Log): Promise<Education[]> {
    return safeExtract(
        async () => {
            const $ = load(await page.content());
            const section = $('section').filter((_, el) => $(el).find('#education').length > 0).first();
            if (!section.length) return [];

            const items: Education[] = [];

            section.find('li.artdeco-list__item').each((_, li) => {
                const $li = $(li);

                // Education uses same pvs-entity__caption-wrapper for date range
                const dateRaw =
                    $li
                        .find('span.pvs-entity__caption-wrapper[aria-hidden="true"]')
                        .toArray()
                        .map((el) => $(el).text().replace(/\s+/g, ' ').trim())
                        .find((t) => /\d{4}/.test(t)) ?? '';

                const mainTexts = $li
                    .find('span[aria-hidden="true"]:not(.pvs-entity__caption-wrapper)')
                    .toArray()
                    .map((el) => $(el).text().replace(/\s+/g, ' ').trim())
                    .filter(Boolean);

                const institution = mainTexts[0] ?? '';
                if (!institution) return;

                const degree = mainTexts[1] ?? '';
                const fieldOfStudy = mainTexts[2] ?? '';
                const years = dateRaw.match(/\d{4}/g) ?? [];

                items.push({
                    institution,
                    degree,
                    field_of_study: fieldOfStudy,
                    start_year: years[0] ?? '',
                    end_year: years[1] ?? '',
                });
            });

            return items;
        },
        [],
        'education',
        log,
    );
}

// ─── Skills ───────────────────────────────────────────────────────────────────

async function extractSkills(page: Page, log: Log): Promise<string[]> {
    return safeExtract(
        async () => {
            // Click "Show all skills" link if present
            const showAllLink = await page.$('section:has(#skills) a[href*="/details/skills"]');
            if (showAllLink) {
                await showAllLink.click().catch(() => {});
                await page.waitForTimeout(1200);
            }

            const $ = load(await page.content());
            const section = $('section').filter((_, el) => $(el).find('#skills').length > 0).first();
            if (!section.length) return [];

            const skills: string[] = [];
            section.find('li.artdeco-list__item').each((_, li) => {
                // Skill name is always the first non-caption span
                const skill = $(li)
                    .find('span[aria-hidden="true"]:not(.pvs-entity__caption-wrapper)')
                    .first()
                    .text()
                    .trim();
                if (skill && !skills.includes(skill)) skills.push(skill);
            });
            return skills;
        },
        [],
        'skills',
        log,
    );
}

// ─── Certifications ───────────────────────────────────────────────────────────

async function extractCertifications(page: Page, log: Log): Promise<Certification[]> {
    return safeExtract(
        async () => {
            const $ = load(await page.content());
            const section = $('section')
                .filter((_, el) => $(el).find('#licenses_and_certifications, #certifications').length > 0)
                .first();
            if (!section.length) return [];

            const items: Certification[] = [];
            section.find('li.artdeco-list__item').each((_, li) => {
                const $li = $(li);

                const mainTexts = $li
                    .find('span[aria-hidden="true"]:not(.pvs-entity__caption-wrapper)')
                    .toArray()
                    .map((el) => $(el).text().replace(/\s+/g, ' ').trim())
                    .filter(Boolean);

                const issueDate =
                    $li
                        .find('span.pvs-entity__caption-wrapper[aria-hidden="true"]')
                        .first()
                        .text()
                        .trim() || '';

                const name = mainTexts[0] ?? '';
                if (!name) return;
                items.push({ name, issuing_org: mainTexts[1] ?? '', issue_date: issueDate });
            });
            return items;
        },
        [],
        'certifications',
        log,
    );
}

// ─── Languages ────────────────────────────────────────────────────────────────

async function extractLanguages(page: Page, log: Log): Promise<string[]> {
    return safeExtract(
        async () => {
            const $ = load(await page.content());
            const section = $('section').filter((_, el) => $(el).find('#languages').length > 0).first();
            if (!section.length) return [];

            const langs: string[] = [];
            section.find('li.artdeco-list__item').each((_, li) => {
                const lang = $(li)
                    .find('span[aria-hidden="true"]:not(.pvs-entity__caption-wrapper)')
                    .first()
                    .text()
                    .trim();
                if (lang) langs.push(lang);
            });
            return langs;
        },
        [],
        'languages',
        log,
    );
}

// ─── Recommendations count ────────────────────────────────────────────────────

async function extractRecommendationsCount(page: Page, log: Log): Promise<number> {
    return safeExtract(
        async () => {
            const $ = load(await page.content());
            const section = $('section').filter((_, el) => $(el).find('#recommendations').length > 0).first();
            return section.length ? section.find('li.artdeco-list__item').length : 0;
        },
        0,
        'recommendations',
        log,
    );
}

// ─── Main orchestrator ────────────────────────────────────────────────────────

export async function scrapeProfile(
    page: Page,
    profileUrl: string,
    input: Input,
    log: Log,
): Promise<ProfileData | null> {
    log.info(`Scraping: ${profileUrl}`);

    const title = await page.title().catch(() => '');
    if (
        title.toLowerCase().includes('page not found') ||
        title.toLowerCase().includes('error') ||
        title.toLowerCase().includes('login')
    ) {
        log.warning(`Page unavailable — skipping: ${profileUrl}`);
        return null;
    }

    // Human-like pause before touching the page
    await page.waitForTimeout(Math.random() * 3000 + 2000);

    await scrollToLoadAllSections(page);
    await expandSections(page);

    const basic = await extractBasicInfo(page, log);

    // Run independent sections in parallel — each has its own safeExtract guard
    const [about, contactInfo, workExperience, education, skills, certifications, languages, recommendationsCount] =
        await Promise.all([
            extractAbout(page, log),
            input.includeContactInfo
                ? extractContactInfo(page, log)
                : Promise.resolve<ContactInfo>({ email: null, phone: null, website: null, twitter: null }),
            input.includeWorkHistory ? extractWorkExperience(page, log) : Promise.resolve([]),
            input.includeEducation ? extractEducation(page, log) : Promise.resolve([]),
            input.includeSkills ? extractSkills(page, log) : Promise.resolve([]),
            extractCertifications(page, log),
            extractLanguages(page, log),
            extractRecommendationsCount(page, log),
        ]);

    const currentJob = workExperience.find((w) => w.end_date === 'Present') ?? workExperience[0];

    log.info(`Done: ${basic.name || profileUrl} | exp:${workExperience.length} edu:${education.length} skills:${skills.length}`);

    return {
        full_name: basic.name,
        headline: basic.headline,
        current_position: currentJob?.title ?? '',
        current_company: currentJob?.company ?? '',
        location: basic.location,
        country: extractCountry(basic.location),
        profile_url: profileUrl,
        profile_picture: basic.profilePicture,
        about,
        contact_info: contactInfo,
        work_experience: workExperience,
        education,
        skills,
        certifications,
        languages,
        connections_count: basic.connectionsCount,
        followers_count: basic.followersCount,
        recommendations_count: recommendationsCount,
        scraped_at: new Date().toISOString(),
    };
}
