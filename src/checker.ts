import type { Config } from "./config.ts";
import type { DoctolibProviderConfig } from "./config.ts";
import { DoctolibProvider } from "./providers/doctolib.ts";
import { sendNotifications, type SlotEvent } from "./notify.ts";

type CheckOutcome =
	| {
			ok: true;
			slots: { startDate: string; endDate?: string }[];
			total?: number;
			reason?: string;
			message?: string;
			nextSlot?: string;
		}
	| { ok: false; error: string };

async function checkProvider(config: DoctolibProviderConfig, signal?: AbortSignal): Promise<CheckOutcome> {
	const provider = new DoctolibProvider(config);
	const result = await provider.check(signal);
	if (result.ok) {
		return {
			ok: true,
			slots: result.slots,
			total: result.total,
			reason: result.reason,
			message: result.message,
			nextSlot: result.nextSlot,
		};
	}
	return { ok: false, error: result.error ?? "unknown error" };
}

/** Run one full check pass across all providers and notify. */
export async function checkOnce(config: Config, signal?: AbortSignal): Promise<void> {
	const checkedAt = new Date().toISOString();
	const events: SlotEvent[] = [];

	for (const providerConfig of config.providers) {
		const outcome = await checkProvider(providerConfig, signal);
		events.push({
			checkedAt,
			providerName: providerConfig.name,
			ok: outcome.ok,
			slots: outcome.ok ? outcome.slots : [],
			total: outcome.ok ? outcome.total : undefined,
			reason: outcome.ok ? outcome.reason : undefined,
			message: outcome.ok ? outcome.message : undefined,
			nextSlot: outcome.ok ? outcome.nextSlot : undefined,
			error: outcome.ok ? undefined : outcome.error,
		});
	}

	await sendNotifications(events, config.notifiers);
}