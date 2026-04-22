export interface Input {
    profileUrls?: string[];
    searchQuery?: string;
    maxResults: number;
    includeContactInfo: boolean;
    includeWorkHistory: boolean;
    includeEducation: boolean;
    includeSkills: boolean;
    proxyConfiguration?: {
        useApifyProxy?: boolean;
        apifyProxyGroups?: string[];
        apifyProxyCountry?: string;
    };
    sessionCookies?: Array<{
        name: string;
        value: string;
        domain: string;
        path?: string;
    }>;
}

export interface ContactInfo {
    email: string | null;
    phone: string | null;
    website: string | null;
    twitter: string | null;
}

export interface WorkExperience {
    title: string;
    company: string;
    location: string;
    start_date: string;
    end_date: string | 'Present';
    duration: string;
    description: string;
}

export interface Education {
    institution: string;
    degree: string;
    field_of_study: string;
    start_year: string;
    end_year: string;
}

export interface Certification {
    name: string;
    issuing_org: string;
    issue_date: string;
}

export interface ProfileData {
    full_name: string;
    headline: string;
    current_position: string;
    current_company: string;
    location: string;
    country: string;
    profile_url: string;
    profile_picture: string;
    about: string;
    contact_info: ContactInfo;
    work_experience: WorkExperience[];
    education: Education[];
    skills: string[];
    certifications: Certification[];
    languages: string[];
    connections_count: string;
    followers_count: string;
    recommendations_count: number;
    scraped_at: string;
}

// Duck-typed logger — compatible with both @apify/log CJS and ESM builds
export interface Logger {
    info(message: string, data?: object): void;
    warning(message: string, data?: object): void;
    error(message: string, data?: object): void;
    debug(message: string, data?: object): void;
}

export type RequestLabel = 'PROFILE' | 'SEARCH';

export interface ProfileRequestData {
    label: 'PROFILE';
}

export interface SearchRequestData {
    label: 'SEARCH';
    searchPage: number;
    totalCollected: number;
}

export type RequestUserData = ProfileRequestData | SearchRequestData;
