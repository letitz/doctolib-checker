import type { DoctolibProviderConfig } from "../config.ts";

/**
 * Response shape of Doctolib's /availabilities.json endpoint.
 * Only the fields the checker reads are typed; extra fields are ignored.
 */
interface AvailabilityDay {
	date?: string;
	slots?: {
		start_date?: string;
		end_date?: string;
	}[];
	[key: string]: unknown;
}

export interface AvailabilityResponse {
	availabilities?: AvailabilityDay[];
	total?: number;
	reason?: string;
	message?: string;
	[key: string]: unknown;
}

export interface DoctolibSlot {
	startDate: string;
	endDate?: string;
}

export interface DoctolibResult {
	ok: boolean;
	slots: DoctolibSlot[];
	/** Raw reason/message from the API when no availability exists (informational). */
	reason?: string;
	message?: string;
	error?: string;
	/** Total open slots reported by the API (may differ from parsed list). */
	total?: number;
}

const BOOKING_BASE = "https://www.doctolib.fr";
const DEFAULT_USER_AGENT =
	"Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

/** Doctolib practice ids look like "practice-804808"; the API wants the bare number. */
export function practiceIdToNumber(id: string): string {
	return id.replace(/^practice-/, "");
}

/** Flatten a Doctolib availabilities response into a list of slots. */
export function parseAvailabilities(data: AvailabilityResponse): DoctolibSlot[] {
	const slots: DoctolibSlot[] = [];
	for (const day of data.availabilities ?? []) {
		for (const slot of day.slots ?? []) {
			if (slot.start_date) {
				slots.push({ startDate: slot.start_date, endDate: slot.end_date });
			}
		}
	}
	return slots;
}

export class DoctolibProvider {
	private readonly config: DoctolibProviderConfig;
	private readonly lookaheadDays: number;
	private readonly userAgent: string;
	private readonly referer: string;

	constructor(config: DoctolibProviderConfig) {
		this.config = config;
		this.lookaheadDays = config.lookaheadDays ?? 7;
		this.userAgent = config.userAgent ?? DEFAULT_USER_AGENT;
		this.referer = this.buildReferer();
	}

	private buildReferer(): string {
		if (this.config.profileSlug) {
			return `${BOOKING_BASE}/dentiste/${this.config.profileSlug}/booking`;
		}
		return `${BOOKING_BASE}/booking`;
	}

	private buildUrl(startDate: Date): string {
		const endDate = new Date(startDate);
		endDate.setDate(endDate.getDate() + this.lookaheadDays);

		const params = new URLSearchParams({
			start_date: startDate.toISOString().split("T")[0],
			visit_motive_ids: String(this.config.motiveId ?? ""),
			agenda_ids: "",
			insurance_sector: "public",
			practice_ids: practiceIdToNumber(this.config.practiceId),
			limit: String(this.lookaheadDays),
		});
		return `${BOOKING_BASE}/availabilities.json?${params.toString()}`;
	}

	/** Build the availability URL for a given start date (exported for tests). */
	buildAvailabilityUrl(startDate: Date): string {
		return this.buildUrl(startDate);
	}

	async check(signal?: AbortSignal): Promise<DoctolibResult> {
		const url = this.buildUrl(new Date());
		try {
			const response = await fetch(url, {
				headers: {
					"user-agent": this.userAgent,
					accept: "application/json, text/plain, */*",
					referer: this.referer,
				},
				signal,
			});

			if (!response.ok) {
				// Capture headers + a short body preview to diagnose bot-protection / challenges.
				const notable = ["server", "cf-ray", "cf-mitigated", "set-cookie"].filter(
					(h) => response.headers.has(h),
				);
				const headersHint = notable.map((h) => `${h}=${response.headers.get(h)}`).join(" ");
				let bodyInfo = "";
				try {
					const text = (await response.text()).slice(0, 3000);
					const markers = ["turnstile", "cf_chl", "_cf_chl", "challenge", "cf-mitigated", "clearance"]
						.filter((m) => text.toLowerCase().includes(m))
						.join(",");
					bodyInfo = `b64=${Buffer.from(text.slice(0, 2000)).toString("base64")} markers={${markers}}`;
				} catch {
					bodyInfo = "(body unreadable)";
				}
				return {
					ok: false,
					slots: [],
					error: `Doctolib returned ${response.status} ${response.statusText} | ${headersHint} | ${bodyInfo}`,
				};
			}

			const data = (await response.json()) as AvailabilityResponse;
			const slots = parseAvailabilities(data);

			return {
				ok: true,
				slots,
				reason: data.reason,
				message: data.message,
				total: data.total,
			};
		} catch (error) {
			const aborted = signal?.aborted;
			return {
				ok: false,
				slots: [],
				error: aborted
					? "Check cancelled"
					: error instanceof Error
						? error.message
						: String(error),
			};
		}
	}
}
