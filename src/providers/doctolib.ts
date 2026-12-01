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
/** Doctolib caps the availabilities window at 15 days per request. */
const MAX_PAGE_LIMIT = 15;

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

	/** Build the availability URL for one window starting at `startDate` (exported for tests). */
	buildAvailabilityUrl(startDate: Date): string {
		return this.buildPageUrl(startDate, Math.min(this.lookaheadDays, MAX_PAGE_LIMIT));
	}

	private buildPageUrl(startDate: Date, limit: number): string {
		const params = new URLSearchParams({
			start_date: startDate.toISOString().split("T")[0],
			visit_motive_ids: String(this.config.motiveId ?? ""),
			agenda_ids: String(this.config.agendaId ?? ""),
			insurance_sector: "public",
			practice_ids: practiceIdToNumber(this.config.practiceId),
			limit: String(limit),
		});
		if (this.config.telehealth) params.set("telehealth", "true");
		return `${BOOKING_BASE}/availabilities.json?${params.toString()}`;
	}

	async check(signal?: AbortSignal): Promise<DoctolibResult> {
		const requestHeaders = {
			"user-agent": this.userAgent,
			accept: "application/json, text/plain, */*",
			referer: this.referer,
		};

		const allSlots: DoctolibSlot[] = [];
		let total = 0;
		let nextSlot: string | undefined;
		let error: string | undefined;
		let startDate = new Date();
		const horizonEnd = new Date(startDate);
		horizonEnd.setDate(horizonEnd.getDate() + this.lookaheadDays);

		try {
			// Page across 15-day windows until we cover the full lookahead horizon.
			while (!signal?.aborted && startDate <= horizonEnd) {
				// The API rejects limit=1, so never request a single-day window.
				const limit = Math.max(2, Math.min(MAX_PAGE_LIMIT, this.remainingDays(startDate, horizonEnd)));
				const response = await fetch(this.buildPageUrl(startDate, limit), { headers: requestHeaders, signal });

				if (!response.ok) {
					error = `Doctolib returned ${response.status} ${response.statusText}`;
					break;
				}

				const data = (await response.json()) as AvailabilityResponse;
				allSlots.push(...parseAvailabilities(data));
				total += data.total ?? 0;
				if (data.next_slot) nextSlot = data.next_slot;

				// Advance past the last returned day, or stop when an empty page ends the horizon.
				const days = data.availabilities ?? [];
				if (days.length > 0) {
					const last = days[days.length - 1].date;
					if (!last) break;
					const next = new Date(last);
					next.setDate(next.getDate() + 1);
					startDate = next;
				} else {
					break;
				}
			}
		} catch (e) {
			const aborted = signal?.aborted;
			error = aborted ? "Check cancelled" : e instanceof Error ? e.message : String(e);
		}

		if (error) {
			return { ok: false, slots: [], error };
		}
		return { ok: true, slots: allSlots, total, nextSlot };
	}

	private remainingDays(from: Date, until: Date): number {
		return Math.max(1, Math.ceil((until.getTime() - from.getTime()) / 86_400_000));
	}
}
