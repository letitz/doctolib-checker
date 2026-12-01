import { test } from "node:test";
import assert from "node:assert/strict";
import {
	parseAvailabilities,
	practiceIdToNumber,
	DoctolibProvider,
	type AvailabilityResponse,
} from "../src/providers/doctolib.ts";
import type { DoctolibProviderConfig } from "../src/config.ts";

test("practiceIdToNumber strips practice- prefix", () => {
	assert.equal(practiceIdToNumber("practice-804808"), "804808");
	assert.equal(practiceIdToNumber("804808"), "804808");
});

test("parseAvailabilities flattens slot structs", () => {
	const data: AvailabilityResponse = {
		availabilities: [
			{
				date: "2026-01-20",
				slots: [
					{ start_date: "2026-01-20T09:00:00.000+01:00", end_date: "2026-01-20T09:30:00.000+01:00" },
					{ start_date: "2026-01-20T10:00:00.000+01:00" },
					{ start_date: "" },
				],
			},
			{ date: "2026-01-21", slots: [] },
		],
	};
	const slots = parseAvailabilities(data);
	assert.equal(slots.length, 2);
	assert.equal(slots[0].startDate, "2026-01-20T09:00:00.000+01:00");
	assert.equal(slots[0].endDate, "2026-01-20T09:30:00.000+01:00");
	assert.equal(slots[1].endDate, undefined);
});

test("parseAvailabilities handles empty response", () => {
	const slots = parseAvailabilities({});
	assert.deepEqual(slots, []);
});

test("parseAvailabilities handles string slots (telehealth)", () => {
	const data: AvailabilityResponse = {
		availabilities: [
			{ date: "2026-12-08", slots: ["2026-12-08T10:10:00.000+01:00", "2026-12-08T11:00:00.000+01:00"] },
		],
	};
	const slots = parseAvailabilities(data);
	assert.equal(slots.length, 2);
	assert.equal(slots[0].startDate, "2026-12-08T10:10:00.000+01:00");
	assert.equal(slots[0].endDate, undefined);
});

test("buildAvailabilityUrl includes practice id and motive id", () => {
	const config: DoctolibProviderConfig = {
		type: "doctolib",
		name: "X",
		practiceId: "practice-804808",
		motiveId: 16044984,
		agendaId: 134188,
		telehealth: true,
		profileSlug: "joyeuse/eva-charpentier",
		lookaheadDays: 7,
	};
	const provider = new DoctolibProvider(config);
	const url = provider.buildAvailabilityUrl(new Date("2026-12-01T00:00:00Z"));
	assert.ok(url.includes("/availabilities.json"));
	assert.ok(url.includes("practice_ids=804808"));
	assert.ok(url.includes("visit_motive_ids=16044984"));
	assert.ok(url.includes("agenda_ids=134188"));
	assert.ok(url.includes("telehealth=true"));
	assert.ok(url.includes("start_date=2026-12-01"));
});

test("buildAvailabilityUrl caps limit at 15 for a long lookahead", () => {
	const config: DoctolibProviderConfig = {
		type: "doctolib",
		name: "X",
		practiceId: "practice-804808",
		lookaheadDays: 90,
	};
	const provider = new DoctolibProvider(config);
	const url = provider.buildAvailabilityUrl(new Date("2026-12-01T00:00:00Z"));
	assert.ok(url.includes("limit=15"), `expected limit=15, got ${url}`);
});

test("check surfaces next_slot from the API", async () => {
	const config: DoctolibProviderConfig = {
		type: "doctolib",
		name: "X",
		practiceId: "practice-804808",
		agendaId: 134188,
		telehealth: true,
	};
	const provider = new DoctolibProvider(config);
	// Inject a fake fetch returning an empty window with a next_slot.
	const originalFetch = globalThis.fetch;
	globalThis.fetch = (async () => {
		const body: AvailabilityResponse = {
			total: 0,
			availabilities: [],
			reason: "no_availabilities",
			next_slot: "2026-12-08T10:10:00.000+01:00",
		};
		return new Response(JSON.stringify(body), { status: 200 }) as Response;
	}) as typeof fetch;
	try {
		const result = await provider.check();
		assert.equal(result.ok, true);
		assert.equal(result.slots.length, 0);
		assert.equal(result.nextSlot, "2026-12-08T10:10:00.000+01:00");
	} finally {
		globalThis.fetch = originalFetch;
	}
});