import { expect, test } from "bun:test";
import { redactLogInfo } from "../helpers/logger.ts";
import { REDACTED, redactSecrets } from "../helpers/redact.ts";

test("redacts credentials and stream identifiers recursively", () => {
	const value = {
		config: {
			password: "web-password",
			password_hash: "web-hash",
			ssh_pass: "ssh-password",
			ssh_pass_hash: "ssh-hash",
			remote_key: "relay-key",
			srt_streamid: "live_stream_key",
			apn: "internet",
		},
		auth: { token: "login-token" },
		setup: { moblink_relay_streamer_password: "relay-password" },
	};
	expect(redactSecrets(value)).toEqual({
		config: {
			password: REDACTED,
			password_hash: REDACTED,
			ssh_pass: REDACTED,
			ssh_pass_hash: REDACTED,
			remote_key: REDACTED,
			srt_streamid: REDACTED,
			apn: "internet",
		},
		auth: { token: REDACTED },
		setup: { moblink_relay_streamer_password: REDACTED },
	});
});

test("redacts array entries and leaves scalars unchanged", () => {
	expect(redactSecrets([{ token: "secret" }, "text", 7, null])).toEqual([
		{ token: REDACTED },
		"text",
		7,
		null,
	]);
});

test("keeps the prototype clean for a __proto__ key", () => {
	const value = JSON.parse('{"__proto__":{"password":"x"},"name":"ok"}');
	const redacted = redactSecrets(value) as Record<string, unknown>;
	expect(Object.getPrototypeOf(redacted)).toBe(Object.prototype);
	expect(redacted.name).toBe("ok");
	expect(({} as Record<string, unknown>).password).toBeUndefined();
});

test("log metadata is redacted without touching level or message", () => {
	const splat = Symbol.for("splat");
	const info = {
		level: "debug",
		message: "WS message",
		ssh_pass: "ssh-password",
		[splat]: [{ auth: { token: "login-token" } }],
		config: { remote_key: "relay-key", apn: "internet" },
	};
	const redacted = redactLogInfo(info);
	expect(redacted.level).toBe("debug");
	expect(redacted.message).toBe("WS message");
	expect(redacted.ssh_pass).toBe(REDACTED);
	expect((redacted as unknown as Record<symbol, unknown>)[splat]).toEqual([
		{ auth: { token: REDACTED } },
	]);
	expect(redacted.config).toEqual({
		remote_key: REDACTED,
		apn: "internet",
	});
});
