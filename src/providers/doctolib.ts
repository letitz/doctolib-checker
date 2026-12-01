import type { DoctolibProviderConfig } from "../config.ts";

/**
 * Response shape of Doctolib's /availabilities.json endpoint.
 * Only the fields the checker reads are typed; extra fields are ignored.
 */
interface AvailabilityDay {
	date?: string;
	/** Either objects {start_date,end_date} (in-person) or plain ISO datetime strings (telehealth). */
	slots?: ({ start_date?: string; end_date?: string; [key: string]: unknown } | string)[];
	[key: string]: unknown;
}

export interface AvailabilityResponse {
	availabilities?: AvailabilityDay[];
	total?: number;
	reason?: string;
	message?: string;
	/** First available slot after the requested window, e.g. an ISO datetime. */
	next_slot?: string;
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
	/** First available slot after the requested window (informational). */
	nextSlot?: string;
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
			if (typeof slot === "string") {
				slots.push({ startDate: slot });
			} else if (slot?.start_date) {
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
			agenda_ids: String(this.config.agendaId ?? ""),
			insurance_sector: "public",
			practice_ids: practiceIdToNumber(this.config.practiceId),
			limit: String(this.lookaheadDays),
		});
		if (this.config.telehealth) params.set("telehealth", "true");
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
				return {
					ok: false,
					slots: [],
					error: `Doctolib returned ${response.status} ${response.statusText}`,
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
				nextSlot: data.next_slot,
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
