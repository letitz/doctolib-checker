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

