import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { loadConfig } from "../src/config.ts";

function writeTempConfig(content: string): { dir: string; path: string } {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "doctolib-config-"));
	const file = path.join(dir, "config.json");
	fs.writeFileSync(file, content, "utf-8");
	return { dir, path: file };
}

test("loads providers and notifiers from config file", () => {
	const { dir, path: file } = writeTempConfig(
		JSON.stringify({
			providers: [
				{
					type: "doctolib",
					name: "Dr X",
					practiceId: "practice-123",
					motiveId: 42,
				},
			],
			notifiers: [{ type: "console" }],
		}),
	);
	try {
		const config = loadConfig(file);
		assert.equal(config.providers.length, 1);
		assert.equal(config.providers[0].name, "Dr X");
		assert.equal(config.providers[0].motiveId, 42);
		assert.equal(config.notifiers.length, 1);
		assert.equal(config.notifiers[0].type, "console");
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test("throws when no providers are configured", () => {
	const { dir, path: file } = writeTempConfig(JSON.stringify({ providers: [] }));
	try {
		assert.throws(() => loadConfig(file), /No providers configured/);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test("environment provider overrides committed list", () => {
	const { dir, path: file } = writeTempConfig(
		JSON.stringify({
			providers: [{ type: "doctolib", name: "Committed", practiceId: "practice-1" }],
			notifiers: [{ type: "console" }],
		}),
	);
	try {
		const saved = { ...process.env };
		process.env.DOCTOLIB_PRACTICE_ID = "practice-999";
		process.env.DOCTOLIB_NAME = "Secret";
		try {
			const config = loadConfig(file);
			assert.equal(config.providers.length, 1);
			assert.equal(config.providers[0].name, "Secret");
			assert.equal(config.providers[0].practiceId, "practice-999");
		} finally {
			process.env = { ...saved };
		}
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test("webhook url env overrides notifier list", () => {
	const { dir, path: file } = writeTempConfig(
		JSON.stringify({
			providers: [{ type: "doctolib", name: "X", practiceId: "practice-1" }],
			notifiers: [{ type: "console" }],
		}),
	);
	try {
		const saved = { ...process.env };
		process.env.DOCTOLIB_WEBHOOK_URL = "https://example.com/hook";
		try {
			const config = loadConfig(file);
			assert.equal(config.notifiers.length, 1);
			assert.equal(config.notifiers[0].type, "webhook");
			if (config.notifiers[0].type === "webhook") {
				assert.equal(config.notifiers[0].url, "https://example.com/hook");
			}
		} finally {
			process.env = { ...saved };
		}
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});