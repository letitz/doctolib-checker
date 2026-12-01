import * as fs from "node:fs";
import * as path from "node:path";

export interface DoctolibProviderConfig {
	type: "doctolib";
	name: string;
	/** Doctolib practice id, e.g. "practice-804808". */
	practiceId: string;
	/** Optional visit motive id to filter slots. */
	motiveId?: string | number;
	/** Profile slug on doctolib.fr, e.g. "joyeuse/eva-charpentier". */
	profileSlug?: string;
	/** How many days ahead to look for slots (default 7). */
	lookaheadDays?: number;
	/** Override the browser user-agent sent to Doctolib. */
	userAgent?: string;
}

export type ProviderConfig = DoctolibProviderConfig;

export interface NotifierConfigWebhook {
	type: "webhook";
	/** URL to POST slot events to. Supports env-var expansion like $WEBHOOK_URL. */
	url: string;
}

export interface NotifierConfigFile {
	type: "file";
	/** Path to append slot events to. */
	path: string;
}

export interface NotifierConfigConsole {
	type: "console";
}

export type NotifierConfig = NotifierConfigWebhook | NotifierConfigFile | NotifierConfigConsole;

export interface Config {
	providers: ProviderConfig[];
	notifiers: NotifierConfig[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeProvider(item: Record<string, unknown>): ProviderConfig {
	const practiceId = typeof item.practiceId === "string" ? item.practiceId : undefined;
	if (!practiceId) {
		throw new Error("Each doctolib provider must define a 'practiceId' (e.g. \"practice-804808\").");
	}
	return {
		type: "doctolib",
		name: typeof item.name === "string" ? item.name : practiceId,
		practiceId,
		motiveId: typeof item.motiveId === "string" || typeof item.motiveId === "number" ? item.motiveId : undefined,
		profileSlug: typeof item.profileSlug === "string" ? item.profileSlug : undefined,
		lookaheadDays: typeof item.lookaheadDays === "number" ? item.lookaheadDays : undefined,
		userAgent: typeof item.userAgent === "string" ? item.userAgent : undefined,
	};
}

function normalizeProviderList(raw: unknown): ProviderConfig[] {
	if (!Array.isArray(raw)) return [];
	return raw
		.filter(isRecord)
		.map(normalizeProvider);
}

function normalizeNotifier(item: Record<string, unknown>): NotifierConfig {
	const type = item.type;
	if (type === "webhook" && typeof item.url === "string") {
		return { type: "webhook", url: expandEnv(item.url) };
	}
	if (type === "file" && typeof item.path === "string") {
		return { type: "file", path: expandEnv(item.path) };
	}
	return { type: "console" };
}

function expandEnv(value: string): string {
	return value.replace(/\$(\w+)|\$\{(\w+)\}/g, (match, a, b) => process.env[a ?? b] ?? match);
}

/**
 * Load the single provider from environment variables / GitHub secrets.
 * Used instead of the committed providers array when a secret is present,
 * so provider details never have to live in the repo.
 */
function providerFromEnv(): ProviderConfig | undefined {
	const practiceId = process.env.DOCTOLIB_PRACTICE_ID;
	if (!practiceId) return undefined;

	const motiveId = process.env.DOCTOLIB_MOTIVE_ID;
	return {
		type: "doctolib",
		name: process.env.DOCTOLIB_NAME ?? practiceId,
		practiceId,
		motiveId: motiveId === undefined ? undefined : Number.isFinite(Number(motiveId)) ? Number(motiveId) : motiveId,
		profileSlug: process.env.DOCTOLIB_PROFILE_SLUG ?? undefined,
		lookaheadDays: process.env.DOCTOLIB_LOOKAHEAD_DAYS
			? Number(process.env.DOCTOLIB_LOOKAHEAD_DAYS)
			: undefined,
		userAgent: process.env.DOCTOLIB_USER_AGENT ?? undefined,
	};
}

export function loadConfig(configPath?: string): Config {
	const filePath = configPath ?? path.join(process.cwd(), "doctolib-checker.json");
	let raw: unknown;
	try {
		raw = JSON.parse(fs.readFileSync(filePath, "utf-8"));
	} catch (error) {
		throw new Error(`Failed to read config at ${filePath}: ${error instanceof Error ? error.message : String(error)}`);
	}
	if (!isRecord(raw)) throw new Error(`Config at ${filePath} must be a JSON object.`);

	// Provider from secrets/env wins; fall back to the committed providers array.
	let providers = normalizeProviderList(raw.providers);
	const envProvider = providerFromEnv();
	if (envProvider) {
		providers = [envProvider];
	}

	if (providers.length === 0) {
		throw new Error(
			"No providers configured. Set DOCTOLIB_PRACTICE_ID (as a secret) or add a provider to doctolib-checker.json.",
		);
	}

	let notifiers: NotifierConfig[] = Array.isArray(raw.notifiers)
		? raw.notifiers.filter(isRecord).map(normalizeNotifier)
		: [{ type: "console" }];

	// A webhook URL from a secret overrides the committed notifier list.
	if (process.env.DOCTOLIB_WEBHOOK_URL) {
		notifiers = [{ type: "webhook", url: process.env.DOCTOLIB_WEBHOOK_URL }];
	}

	return { providers, notifiers };
}
