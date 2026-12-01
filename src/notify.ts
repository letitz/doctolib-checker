import * as fs from "node:fs";
import type { NotifierConfig } from "./config.ts";

export interface SlotEvent {
	checkedAt: string;
	providerName: string;
	ok: boolean;
	slots: { startDate: string; endDate?: string }[];
	reason?: string;
	message?: string;
	error?: string;
	total?: number;
	nextSlot?: string;
}

function formatEvent(event: SlotEvent): string {
	const lines: string[] = [];
	lines.push(`[${event.checkedAt}] ${event.providerName}`);

	if (!event.ok) {
		lines.push(`  ERROR: ${event.error ?? "unknown error"}`);
		return lines.join("\n");
	}

	if (event.slots.length === 0) {
		const hint = event.message ?? (event.reason === "no_availabilities" ? "No availability" : "");
		const next = event.nextSlot ? ` | next slot ${new Date(event.nextSlot).toLocaleString()}` : "";
		lines.push(`  No slots${hint ? ` (${hint})` : ""}${next}`);
		return lines.join("\n");
	}

	lines.push(`  ${event.slots.length} slot(s):`);
	for (const slot of event.slots.slice(0, 10)) {
		lines.push(`    ${slot.startDate}${slot.endDate ? ` → ${slot.endDate}` : ""}`);
	}
	if (event.slots.length > 10) {
		lines.push(`    ... and ${event.slots.length - 10} more`);
	}
	return lines.join("\n");
}

async function dispatch(event: SlotEvent, notifier: NotifierConfig): Promise<void> {
	switch (notifier.type) {
		case "console": {
			console.log(formatEvent(event));
			break;
		}
		case "webhook": {
			const response = await fetch(notifier.url, {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify(event),
			});
			if (!response.ok) {
				throw new Error(`webhook returned ${response.status} ${response.statusText}`);
			}
			break;
		}
		case "file": {
			await fs.promises.appendFile(notifier.path, `${JSON.stringify(event)}\n`, "utf-8");
			break;
		}
		case "ntfy": {
			// Availability counts as slots within the window OR a next_slot just beyond it.
			const hasAvailability = event.slots.length > 0 || Boolean(event.nextSlot);
			// ntfy topics are public; only push to avoid noise and limit exposure.
			if (notifier.notifyOnlyOnSlots && !hasAvailability) return;

			let payload: string;
			if (event.slots.length > 0) {
				payload =
					`${event.providerName}: ${event.slots.length} slot(s) available!\n` +
					event.slots
						.slice(0, 5)
						.map((s) => new Date(s.startDate).toLocaleString())
						.join("\n");
			} else if (event.nextSlot) {
				payload =
					`${event.providerName}: next slot available just beyond the window\n` +
					`first slot: ${new Date(event.nextSlot).toLocaleString()}`;
			} else {
				payload = `${event.providerName}: no slots`;
			}

			await fetch(`https://ntfy.sh/${encodeURIComponent(notifier.topic)}`, {
				method: "POST",
				headers: {
					"content-type": "text/plain",
					"title": "doctolib-checker",
					priority: hasAvailability ? "high" : "default",
				},
				body: payload,
			});
			break;
		}
	}
}

export async function sendNotifications(events: SlotEvent[], notifiers: NotifierConfig[]): Promise<void> {
	for (const event of events) {
		for (const notifier of notifiers) {
			try {
				await dispatch(event, notifier);
			} catch (error) {
				// A failing notifier must not take down the whole check.
				console.error(
					`Notifier "${notifier.type}" failed for ${event.providerName}: ${error instanceof Error ? error.message : String(error)}`,
				);
			}
		}
	}
}