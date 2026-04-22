# 🔗 LinkedIn Profile Scraper

<div align="center">

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)
![Playwright](https://img.shields.io/badge/Playwright-2EAD33?style=for-the-badge&logo=playwright&logoColor=white)
![Apify](https://img.shields.io/badge/Apify-00B2FF?style=for-the-badge&logo=apify&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-2496ED?style=for-the-badge&logo=docker&logoColor=white)

**Extract complete, structured LinkedIn profile data at scale.**  
Built with [Crawlee](https://crawlee.dev) + Playwright (Firefox) on the [Apify Platform](https://apify.com).

</div>

---

## 📋 Table of Contents

- [Overview](#-overview)
- [Features](#-features)
- [Project Architecture](#️-project-architecture)
- [File Structure](#-file-structure)
- [How It Works](#-how-it-works)
- [Input Parameters](#-input-parameters)
- [Output Format](#-output-format)
- [Output Data Fields](#-output-data-fields)
- [Getting Started](#-getting-started)
  - [Running Locally](#running-locally)
  - [Deploying to Apify](#deploying-to-apify)
- [Session Cookies Guide](#-session-cookies-guide)
- [Anti-Detection Techniques](#-anti-detection-techniques)
- [Use Cases](#-use-cases)
- [Cost Estimation](#-cost-estimation)
- [Tips for Best Results](#-tips-for-best-results)
- [FAQ & Legal Disclaimer](#-faq--legal-disclaimer)
- [Tech Stack](#-tech-stack)

---

## 🌟 Overview

**LinkedIn Profile Scraper** is a production-grade [Apify Actor](https://apify.com/actors) that navigates LinkedIn profiles (both public and authenticated), extracts all available structured data, and delivers it as clean JSON — ready for your CRM, ATS, spreadsheet, or data pipeline.

You can provide:
- ✅ **Explicit profile URLs** — scrape exactly the profiles you need
- ✅ **A keyword search query** — auto-discover profiles via LinkedIn's people search, with pagination support (up to 10 pages / 100+ results per query)

---

## ✨ Features

| Feature | Details |
|---|---|
| 🔍 **Dual Input Modes** | Scrape by direct URL or keyword search query |
| 📄 **Full Profile Data** | Name, headline, about, location, photo, connections, followers |
| 💼 **Work History** | Title, company, location, dates, duration, description (multi-role support) |
| 🎓 **Education** | Institution, degree, field of study, years |
| 🛠️ **Skills** | All skills listed on the profile |
| 📜 **Certifications** | Name, issuing organization, issue date |
| 🌍 **Languages** | All languages listed on the profile |
| 📬 **Contact Info** | Email, phone, website, Twitter (requires session cookies) |
| 🤖 **Anti-Detection** | Firefox browser, fingerprints, random delays, jitter, human-like scroll |
| 🔐 **Cookie Auth** | Provide `li_at` session cookies for logged-in scraping |
| 🌐 **Proxy Support** | Apify Residential & Datacenter proxy integration |
| 🔄 **Auto-Retry** | Up to 3 retries per request, rate-limit detection & backoff |
| 📤 **Apify Dataset** | All results pushed to Apify's built-in key-value dataset |
| 🐳 **Docker Ready** | Full Dockerfile included for self-hosted deployment |

---

## 🏗️ Project Architecture

```
Input (profileUrls or searchQuery)
            │
            ▼
┌───────────────────────┐
│      main.ts          │  ← Actor entrypoint, seeds requests, configures crawler
│  (PlaywrightCrawler)  │
└──────────┬────────────┘
           │
     ┌─────┴──────┐
     ▼            ▼
┌─────────┐  ┌──────────┐
│ PROFILE │  │  SEARCH  │  ← routes.ts (request handlers)
│ handler │  │  handler │
└────┬────┘  └────┬─────┘
     │             │
     │        ┌────┴────────────────────┐
     │        │  search.ts              │
     │        │  extractProfileUrls()   │
     │        │  isLoginWall()          │
     │        │  isRateLimited()        │
     │        └─────────────────────────┘
     │
     ▼
┌────────────────────────┐
│      scraper.ts        │  ← Core data extraction engine
│  scrapeProfile()       │
│  ├─ extractBasicInfo() │
│  ├─ extractAbout()     │
│  ├─ extractContactInfo()│
│  ├─ extractWorkExp()   │
│  ├─ extractEducation() │
│  ├─ extractSkills()    │
│  ├─ extractCerts()     │
│  ├─ extractLanguages() │
│  └─ extractRecomms()   │
└────────────┬───────────┘
             │
             ▼
     Actor.pushData()  →  Apify Dataset (JSON)
```

---

## 📁 File Structure

```
linkedin-profile-scraper/
├── .actor/
│   ├── actor.json           # Actor metadata (name, version, runtime)
│   ├── input_schema.json    # Input parameter definitions for Apify Console UI
│   ├── dataset_schema.json  # Output dataset column definitions
│   └── output_schema.json   # Output schema declaration
├── src/
│   ├── main.ts              # Actor entrypoint — seeds requests, configures PlaywrightCrawler
│   ├── routes.ts            # Request router — PROFILE and SEARCH handlers
│   ├── scraper.ts           # Core scraping logic — all section extractors
│   ├── search.ts            # Search result URL extraction and guard helpers
│   ├── types.ts             # TypeScript interfaces (Input, ProfileData, etc.)
│   └── utils.ts             # Shared helpers (URL normalizer, date parser, delays)
├── test/                    # Vitest unit tests
├── Dockerfile               # Docker build for self-hosted / custom Apify runtime
├── package.json
├── tsconfig.json
├── eslint.config.mjs
└── .prettierrc
```

---

## ⚙️ How It Works

### 1. Initialization (`main.ts`)
The Actor reads the input, validates that at least `profileUrls` or `searchQuery` is provided, then seeds the crawler with initial requests labelled either `PROFILE` or `SEARCH`.

### 2. Request Routing (`routes.ts`)
Crawlee's router dispatches each request to the correct handler:

- **`PROFILE` handler** — Calls `scrapeProfile()`, guards against login walls and rate limits, pushes result to the Apify dataset, and waits 3–7 seconds before the next request.
- **`SEARCH` handler** — Extracts profile URLs from the search results page, enqueues them as `PROFILE` requests, and paginates up to page 10 until `maxResults` is reached.

### 3. Profile Scraping (`scraper.ts`)
Each profile page goes through:
1. **Scroll** — Simulates human scrolling to trigger lazy-loaded sections (up to 25,000px)
2. **Expand** — Clicks "Show all experiences", "Show all skills", etc.
3. **Parallel extraction** — All sections (work, education, skills, etc.) are extracted concurrently using `Promise.all()`
4. **Data assembly** — Results are merged into a single `ProfileData` object and pushed to the dataset

### 4. Anti-Detection (`main.ts` + `utils.ts`)
- **Firefox** browser (far less detectable on LinkedIn than Chrome/Chromium)
- **Browser fingerprints** via `useFingerprints: true`
- **Randomised viewport** size on every navigation
- **`Accept-Language` / `Cache-Control` headers** matching a real browser
- **Random delays** (500ms–2000ms jitter post-navigation; 3–7s between requests)
- **Human-like scroll** in 700px steps with 300ms intervals

---

## 📥 Input Parameters

| Parameter | Type | Default | Required | Description |
|---|---|---|---|---|
| `profileUrls` | `string[]` | — | One of these | List of LinkedIn profile URLs to scrape directly |
| `searchQuery` | `string` | — | One of these | Keyword query for LinkedIn people search |
| `maxResults` | `integer` | `50` | No | Maximum profiles to collect (1–1000) |
| `includeContactInfo` | `boolean` | `true` | No | Extract email, phone, website, Twitter |
| `includeWorkHistory` | `boolean` | `true` | No | Extract full work experience |
| `includeEducation` | `boolean` | `true` | No | Extract education history |
| `includeSkills` | `boolean` | `true` | No | Extract listed skills |
| `sessionCookies` | `array` | — | No | LinkedIn session cookies for authenticated access |
| `proxyConfiguration` | `object` | `{}` | No | Apify proxy settings for IP rotation |

### Example Input — Direct URLs

```json
{
  "profileUrls": [
    "https://www.linkedin.com/in/satya-nadella/",
    "https://www.linkedin.com/in/sundarpichai/"
  ],
  "includeContactInfo": true,
  "includeWorkHistory": true,
  "includeEducation": true,
  "includeSkills": true
}
```

### Example Input — Search Query

```json
{
  "searchQuery": "Senior Data Engineer Berlin",
  "maxResults": 100,
  "includeContactInfo": true,
  "includeWorkHistory": true,
  "includeEducation": true,
  "includeSkills": true,
  "proxyConfiguration": {
    "useApifyProxy": true,
    "apifyProxyGroups": ["RESIDENTIAL"]
  }
}
```

### Example Input — With Session Cookies

```json
{
  "searchQuery": "VP Sales SaaS London",
  "maxResults": 50,
  "sessionCookies": [
    {
      "name": "li_at",
      "value": "YOUR_LI_AT_COOKIE_VALUE",
      "domain": ".linkedin.com",
      "path": "/"
    },
    {
      "name": "JSESSIONID",
      "value": "YOUR_JSESSIONID_VALUE",
      "domain": ".linkedin.com",
      "path": "/"
    }
  ]
}
```

---

## 📤 Output Format

Each scraped profile is stored as one item in the Apify dataset:

```json
{
  "full_name": "Jane Smith",
  "headline": "Senior Data Engineer at Acme Corp | Python | Spark | AWS",
  "current_position": "Senior Data Engineer",
  "current_company": "Acme Corp",
  "location": "Berlin, Germany",
  "country": "Germany",
  "profile_url": "https://www.linkedin.com/in/jane-smith/",
  "profile_picture": "https://media.licdn.com/dms/image/...",
  "about": "Passionate data engineer with 8+ years building scalable pipelines...",
  "contact_info": {
    "email": "jane@example.com",
    "phone": null,
    "website": "https://janesmith.dev",
    "twitter": "@janesmith"
  },
  "work_experience": [
    {
      "title": "Senior Data Engineer",
      "company": "Acme Corp",
      "location": "Berlin, Germany (Hybrid)",
      "start_date": "Jan 2022",
      "end_date": "Present",
      "duration": "2 yrs 4 mos",
      "description": "Led migration of data warehouse to Snowflake..."
    },
    {
      "title": "Data Engineer",
      "company": "StartupXYZ",
      "location": "Remote",
      "start_date": "Mar 2019",
      "end_date": "Dec 2021",
      "duration": "2 yrs 9 mos",
      "description": ""
    }
  ],
  "education": [
    {
      "institution": "Technical University of Berlin",
      "degree": "Master of Science",
      "field_of_study": "Computer Science",
      "start_year": "2014",
      "end_year": "2016"
    }
  ],
  "skills": ["Python", "Apache Spark", "AWS", "Snowflake", "dbt", "Airflow"],
  "certifications": [
    {
      "name": "AWS Certified Data Analytics – Specialty",
      "issuing_org": "Amazon Web Services",
      "issue_date": "Issued Mar 2023"
    }
  ],
  "languages": ["English", "German"],
  "connections_count": "500+",
  "followers_count": "1,240",
  "recommendations_count": 7,
  "scraped_at": "2026-04-22T09:15:33.000Z"
}
```

Results can be downloaded in **JSON, CSV, JSONL, XML, HTML, or Excel** from the Apify Console Output tab or via the [Apify API](https://docs.apify.com/api/v2).

---

## 📊 Output Data Fields

| Field | Type | Description |
|---|---|---|
| `full_name` | `string` | Person's full name |
| `headline` | `string` | LinkedIn headline text below the name |
| `current_position` | `string` | Most recent (or current) job title |
| `current_company` | `string` | Most recent (or current) employer |
| `location` | `string` | City, Region, Country |
| `country` | `string` | Country extracted from location string |
| `profile_url` | `string` | Canonical LinkedIn profile URL |
| `profile_picture` | `string` | Profile photo CDN URL |
| `about` | `string` | About / Summary section text |
| `contact_info` | `object` | `{ email, phone, website, twitter }` |
| `work_experience` | `array` | List of positions — see sub-fields below |
| `work_experience[].title` | `string` | Job title |
| `work_experience[].company` | `string` | Company name |
| `work_experience[].location` | `string` | Work location / modality |
| `work_experience[].start_date` | `string` | Start month/year |
| `work_experience[].end_date` | `string` | End month/year or `"Present"` |
| `work_experience[].duration` | `string` | Duration string (e.g. `"2 yrs 4 mos"`) |
| `work_experience[].description` | `string` | Role description text |
| `education` | `array` | List of educational entries |
| `education[].institution` | `string` | School / university name |
| `education[].degree` | `string` | Degree type |
| `education[].field_of_study` | `string` | Major / field |
| `education[].start_year` | `string` | Start year |
| `education[].end_year` | `string` | End year |
| `skills` | `string[]` | Array of skill strings |
| `certifications` | `array` | Licenses and certifications |
| `certifications[].name` | `string` | Certificate name |
| `certifications[].issuing_org` | `string` | Issuing organization |
| `certifications[].issue_date` | `string` | Issue / expiry date text |
| `languages` | `string[]` | Languages listed on profile |
| `connections_count` | `string` | Connection count (e.g. `"500+"`) |
| `followers_count` | `string` | Follower count |
| `recommendations_count` | `number` | Number of recommendations received |
| `scraped_at` | `string` | ISO 8601 timestamp of collection |

---

## 🚀 Getting Started

### Prerequisites

- **Node.js** >= 18.0.0
- **npm** >= 8
- **Apify CLI** (for local runs and deployment)

### Running Locally

```bash
# 1. Clone the repository
git clone https://github.com/yash1raj234/Linkedin_Profile_scrapper.git
cd Linkedin_Profile_scrapper

# 2. Install dependencies (also installs Playwright browsers)
npm install

# 3. Install the Apify CLI globally
npm install -g apify-cli

# 4. Login to your Apify account
apify login

# 5. Create a local input file
cat > storage/key_value_stores/default/INPUT.json << 'EOF'
{
  "profileUrls": ["https://www.linkedin.com/in/satya-nadella/"],
  "includeWorkHistory": true,
  "includeEducation": true,
  "includeSkills": true,
  "includeContactInfo": false
}
EOF

# 6. Run the Actor locally
apify run

# Alternative: Run directly with tsx (faster for development)
npm run start:dev
```

Output will be saved to `storage/datasets/default/`.

### Building the Project

```bash
# Compile TypeScript to dist/
npm run build

# Run the compiled output (production mode)
npm run start:prod
```

### Linting & Formatting

```bash
# Check for lint errors
npm run lint

# Auto-fix lint errors
npm run lint:fix

# Check formatting
npm run format:check

# Apply formatting
npm run format
```

### Running Tests

```bash
npm test
```

### Deploying to Apify

```bash
# Push and deploy to your Apify account
apify push
```

After deployment, the Actor will be available in your [Apify Console](https://console.apify.com) under "My Actors".

### Docker (Self-Hosted)

```bash
# Build the Docker image
docker build -t linkedin-profile-scraper .

# Run locally in Docker
docker run --rm \
  -e APIFY_TOKEN=your_token \
  linkedin-profile-scraper
```

---

## 🍪 Session Cookies Guide

Contact info (email, phone, website, Twitter) and protected profile sections are only visible to logged-in LinkedIn users. To enable authenticated scraping:

### Step-by-step: Export your LinkedIn cookies

1. Open [linkedin.com](https://www.linkedin.com) in Chrome or Firefox and **log in**
2. Press `F12` to open DevTools → go to **Application** tab (Chrome) or **Storage** tab (Firefox)
3. Under **Cookies** → `https://www.linkedin.com`, find:
   - `li_at` — your main session token
   - `JSESSIONID` — your CSRF token
4. Copy both **Name** and **Value** fields
5. Paste them into the `sessionCookies` input:

```json
"sessionCookies": [
  {
    "name": "li_at",
    "value": "AQEDARxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
    "domain": ".linkedin.com",
    "path": "/"
  },
  {
    "name": "JSESSIONID",
    "value": "ajax:1234567890123456789",
    "domain": ".linkedin.com",
    "path": "/"
  }
]
```

> ⚠️ **Security Warning:** Never share your `li_at` cookie publicly. It provides full access to your LinkedIn account. Treat it like a password.

---

## 🛡️ Anti-Detection Techniques

This scraper implements multiple layers of bot-detection evasion:

| Technique | Implementation |
|---|---|
| **Firefox browser** | `launchContext: { launcher: firefox }` — LinkedIn's bot detection is tuned to block Chromium |
| **Browser fingerprinting** | `useFingerprints: true` in `browserPoolOptions` — randomises canvas, WebGL, fonts |
| **Randomised viewport** | `1280–1480 × 720–920px` — varies per navigation |
| **Realistic HTTP headers** | `Accept-Language`, `Accept`, `Cache-Control`, `Pragma` headers mirroring a real browser |
| **Human-like scrolling** | `scrollToLoadAllSections()` — scrolls in 700px steps with 300ms intervals |
| **Random request delays** | 3–7 seconds between profile requests |
| **Navigation jitter** | 500–2000ms random pause after every page load |
| **Rate-limit detection** | Detects LinkedIn's 429/redirect responses and backs off 10–15 seconds |
| **Login wall detection** | Checks for auth redirect and logs a warning before skipping |
| **`networkidle` wait** | Waits for full network quiet before extracting (non-fatal timeout) |

---

## 💡 Use Cases

| Use Case | Example Query / Input |
|---|---|
| 🎯 **B2B Lead Generation** | `"VP Sales SaaS London"` → export to CRM |
| 🔎 **Recruitment / Talent Sourcing** | `"Machine Learning Engineer Berlin"` → ATS enrichment |
| 📊 **Market Research** | `"CTO Fintech India"` → analyse skill trends |
| 📬 **Personalised Outreach** | Direct URLs from Sales Navigator → enrich with contact info |
| 🎓 **Academic Research** | Career trajectory analysis at scale |
| 🏢 **Competitive Intelligence** | Scrape employees of a target company |

---

## 💰 Cost Estimation

This Actor consumes **Apify Compute Units (CUs)** based on browser time. Approximate estimates:

| Task | Estimated CUs |
|---|---|
| 10 profiles via direct URLs | ~0.05 CU |
| 50 profiles via search query | ~0.30 CU |
| 200 profiles via search | ~1.20 CU |
| 1,000 profiles | ~6.00 CU |

The **Apify Free tier** includes $5 of credit monthly — enough for ~300–500 profiles per month at no cost.

> **Tip:** Using Apify Residential Proxies adds ~$0.40/GB of traffic but dramatically reduces IP bans on large runs (500+ profiles).

---

## 💎 Tips for Best Results

- **Add session cookies** — LinkedIn shows far more data (contact info, full experience, private profiles) when you're authenticated. Export your `li_at` cookie and add it to `sessionCookies`.
- **Use residential proxies** — For runs over 100 profiles, enable Apify Residential Proxies (`apifyProxyGroups: ["RESIDENTIAL"]`) to rotate IPs and avoid detection.
- **Be specific with search queries** — `"Head of Engineering fintech UK"` returns far more relevant results than `"engineer"`. Narrow by title, industry, and location.
- **Start small, then scale** — Run with `maxResults: 10` first to validate the output format fits your use case, then scale up.
- **Don't touch concurrency** — The crawler runs at `maxConcurrency: 1` intentionally. Increasing it will trigger LinkedIn's bot detection immediately.
- **Schedule recurring runs** — Use Apify's built-in Scheduler to run nightly or weekly for fresh lead lists.
- **Check debug snapshots** — On the first profile, a `debug-screenshot.png` and `debug-html.html` are saved to the Actor's key-value store to help diagnose selector issues.

---

## ❓ FAQ & Legal Disclaimer

### Is scraping LinkedIn legal?

This Actor scrapes **publicly available data** from LinkedIn. The legality of web scraping public data has been upheld in multiple court decisions (*hiQ Labs v. LinkedIn*, 9th Circuit 2022). However, you are solely responsible for ensuring your use complies with:
- LinkedIn's [Terms of Service](https://www.linkedin.com/legal/user-agreement)
- GDPR (EU), CCPA (California), and your local privacy regulations
- Ethical data handling practices

Do not use this Actor to collect data for spam, harassment, mass unsolicited contact, or any purpose that violates privacy laws.

### Why is contact info empty?

Contact info on LinkedIn is only visible to logged-in users. Provide session cookies via the `sessionCookies` input field to unlock this data.

### Why does the scraper stop early?

LinkedIn may redirect to a login page (auth wall) or rate-limit your IP. Solutions:
1. Add `sessionCookies` for authenticated scraping
2. Enable Apify Residential Proxies to rotate IPs
3. Reduce `maxResults` for smaller test runs

### Can I use this without an Apify account?

Yes! You can run the Actor **locally** using the Apify CLI without deploying to the platform. Output will be saved to the `storage/` directory. See [Running Locally](#running-locally).

### Can I schedule recurring runs?

Yes — use the Apify Console **Schedules** feature to trigger this Actor on a cron schedule (e.g., nightly at midnight for fresh lead data).

### Why Firefox and not Chrome?

LinkedIn's bot detection is specifically tuned to flag headless Chromium. Firefox is detected far less frequently in real-world testing, making it the safer choice for production scraping at scale.

### What's the maximum profiles I can scrape?

The Actor supports up to `maxResults: 1000` profiles per run. LinkedIn's people search paginates up to 10 pages (~100 profiles per search query). For larger datasets, use multiple targeted search queries.

---

## 🔧 Tech Stack

| Technology | Purpose |
|---|---|
| [TypeScript](https://www.typescriptlang.org/) | Type-safe source language |
| [Node.js](https://nodejs.org/) ≥ 18 | Runtime environment |
| [Playwright](https://playwright.dev/) (Firefox) | Headless browser automation |
| [Crawlee](https://crawlee.dev/) (`@crawlee/playwright`) | Crawler framework — routing, retries, concurrency |
| [Cheerio](https://cheerio.js.org/) | Fast server-side HTML parsing for static sections |
| [Apify SDK](https://docs.apify.com/sdk/js/) | Actor lifecycle, dataset storage, proxy management |
| [Vitest](https://vitest.dev/) | Unit testing framework |
| [ESLint](https://eslint.org/) + [Prettier](https://prettier.io/) | Code quality and formatting |
| [Docker](https://www.docker.com/) | Containerised deployment |

---

## 📄 License

ISC License — see [LICENSE](LICENSE) for details.

---

<div align="center">

Made with ❤️ as part of the **90 Days Challenge**

⭐ Star this repo if you found it useful!

</div>
