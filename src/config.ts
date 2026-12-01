import * as fs from "node:fs";
import * as path from "node:path";

export interface DoctolibProviderConfig {
	type: "doctolib";
	name: string;
	/** Doctolib practice id, e.g. "practice-804808". */
	practiceId: string;
	/** Optional visit motive id to filter slots. */
	motiveId?: string | number;
	/** Optional agenda id(s), comma-separated. Needed for some practices/telehealth. */
	agendaId?: string | number;
	/** Whether to request telehealth (video) slots. */
	telehealth?: boolean;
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

export interface NotifierConfigNtfy {
	type: "ntfy";
	/** ntfy topic name, e.g. "doctolib-amber-heron-tidal-clover". */
	topic: string;
	/** Only notify when slots are found (default true). */
	notifyOnlyOnSlots?: boolean;
}

export type NotifierConfig =
	| NotifierConfigWebhook
	| NotifierConfigFile
	| NotifierConfigConsole
	| NotifierConfigNtfy;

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
		agendaId: typeof item.agendaId === "string" || typeof item.agendaId === "number" ? item.agendaId : undefined,
		telehealth: item.telehealth === true ? true : undefined,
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
		return { type: "webhook", url: item.url };
	}
	if (type === "file" && typeof item.path === "string") {
		return { type: "file", path: item.path };
	}
	if (type === "ntfy" && typeof item.topic === "string" && item.topic.trim() !== "") {
		return { type: "ntfy", topic: item.topic.trim(), notifyOnlyOnSlots: item.notifyOnlyOnSlots !== false };
	}
	return { type: "console" };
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

	const providers = normalizeProviderList(raw.providers);
	if (providers.length === 0) {
		throw new Error("No providers configured. Add at least one provider to doctolib-checker.json.");
	}

	const notifiers: NotifierConfig[] = Array.isArray(raw.notifiers)
		? raw.notifiers.filter(isRecord).map(normalizeNotifier)
		: [{ type: "console" }];

	return { providers, notifiers };
}
