import { afterAll, expect, mock, spyOn, test } from "bun:test";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

let now = 0;
const time = await import("../helpers/time.ts");

mock.module("../helpers/time.ts", () => ({ ...time, getms: () => now }));
mock.module("../helpers/logger.ts", () => ({
	logger: { debug: () => {}, error: () => {}, info: () => {}, warn: () => {} },
}));
mock.module("../modules/setup.ts", () => ({
	setup: { apt_update_enabled: true },
}));
mock.module("../modules/network/gateways.ts", () => ({
	queueUpdateGw: () => {},
}));
mock.module("../modules/streaming/streaming.ts", () => ({
	getIsStreaming: () => false,
}));
mock.module("../modules/ui/notifications.ts", () => ({
	notificationBroadcast: () => {},
}));
mock.module("../modules/ui/websocket-server.ts", () => ({
	broadcastMsg: () => {},
}));

const { periodicCheckForSoftwareUpdates } = await import(
	"../modules/system/software-updates.ts"
);

const directory = mkdtempSync(join(tmpdir(), "belaui-update-test-"));
const path = process.env.PATH;
process.env.PATH = `${directory}:${path}`;

function fakeAptGet(script: string) {
	const file = join(directory, "apt-get");
	writeFileSync(file, `#!/bin/sh\n${script}\n`);
	chmodSync(file, 0o755);
}

// Resolves with the delay of the next check, without waiting for it
async function runCheck() {
	const original = globalThis.setTimeout;
	const { promise, resolve } = Promise.withResolvers<number>();
	const timer = spyOn(globalThis, "setTimeout").mockImplementation(((
		callback: () => void,
		ms?: number,
	) => {
		if (callback !== periodicCheckForSoftwareUpdates) {
			return original(callback, ms);
		}
		resolve(ms ?? 0);
		return undefined;
	}) as unknown as typeof setTimeout);
	periodicCheckForSoftwareUpdates();
	const delay = await promise;
	timer.mockRestore();
	now += delay;
	return delay;
}

afterAll(() => {
	process.env.PATH = path;
	rmSync(directory, { recursive: true });
});

for (const [name, script] of [
	["with a message", "echo unreachable >&2; exit 100"],
	["without a message", "exit 100"],
] as const) {
	test(`a check failing ${name} is retried after 10 s, then every minute`, async () => {
		fakeAptGet("echo '0 upgraded, 0 newly installed'");
		expect(await runCheck()).toBe(time.oneHour);

		fakeAptGet(script);
		for (let i = 0; i < 11; i++) expect(await runCheck()).toBe(10 * 1000);
		expect(await runCheck()).toBe(time.oneMinute);
		expect(await runCheck()).toBe(time.oneMinute);
	});
}
