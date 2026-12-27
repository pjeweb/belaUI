import { expect, test } from "bun:test";
import {
	isNmConnectionActive,
	modemNmConfigChanged,
	normalizeModemNmFields,
	shouldDisconnectModemOnSave,
} from "../modules/modems/modem-reconnect.ts";
import {
	needsNewModemConnection,
	sanitizeModemConfigForNetworkManager,
} from "../modules/modems/modem-update-loop.ts";
import type { ModemConfig } from "../modules/modems/modems-state.ts";
import { setup } from "../modules/setup.ts";

function withGsmAutoconfig(enabled: boolean, run: () => void) {
	const previous = setup.has_gsm_autoconfig;
	setup.has_gsm_autoconfig = enabled;
	try {
		run();
	} finally {
		setup.has_gsm_autoconfig = previous;
	}
}

test("needsNewModemConnection reuses an existing NM connection", () => {
	expect(needsNewModemConnection(undefined)).toBe(false);
	const existing: ModemConfig = {
		conn: "uuid-123",
		autoconfig: false,
		apn: "internet",
		username: "",
		password: "",
		roaming: false,
		network: "",
	};
	expect(needsNewModemConnection(existing)).toBe(false);
	const fresh: ModemConfig = { ...existing, conn: undefined };
	expect(needsNewModemConnection(fresh)).toBe(true);
});

test("sanitizeModemConfigForNetworkManager clears manual fields when auto-APN is active", () => {
	withGsmAutoconfig(true, () => {
		const config: ModemConfig = {
			autoconfig: true,
			apn: "stale.apn",
			username: "alice",
			password: "secret",
			roaming: false,
			network: "26201",
		};
		const fields = sanitizeModemConfigForNetworkManager(config);
		expect(fields).toEqual({
			"gsm.apn": "",
			"gsm.username": "",
			"gsm.password": "",
			"gsm.password-flags": "4",
			"gsm.home-only": "yes",
			"gsm.network-id": "",
			"gsm.auto-config": "yes",
		});
		expect(config.apn).toBe("");
		expect(config.username).toBe("");
		expect(config.password).toBe("");
	});
});

test("sanitizeModemConfigForNetworkManager preserves manual fields when auto-APN is disabled", () => {
	withGsmAutoconfig(false, () => {
		const config: ModemConfig = {
			autoconfig: true,
			apn: "manual.apn",
			username: "bob",
			password: "pw",
			roaming: true,
			network: "26201",
		};
		const fields = sanitizeModemConfigForNetworkManager(config);
		expect(fields).toEqual({
			"gsm.apn": "manual.apn",
			"gsm.username": "bob",
			"gsm.password": "pw",
			"gsm.password-flags": "0",
			"gsm.home-only": "no",
			"gsm.network-id": "26201",
			"gsm.auto-config": "no",
		});
		expect(config.autoconfig).toBe(false);
	});
});

test("modemNmConfigChanged compares normalized copies without mutating inputs", () => {
	withGsmAutoconfig(true, () => {
		const previous: ModemConfig = {
			autoconfig: true,
			apn: "",
			username: "",
			password: "",
			roaming: false,
			network: "",
		};
		const staleBehindAuto: ModemConfig = {
			autoconfig: true,
			apn: "stale.apn",
			username: "u",
			password: "p",
			roaming: false,
			network: "26201",
		};
		expect(modemNmConfigChanged(previous, staleBehindAuto)).toBe(false);
		expect(staleBehindAuto.apn).toBe("stale.apn");
		expect(normalizeModemNmFields(staleBehindAuto)["gsm.apn"]).toBe("");

		const roamingEnabled: ModemConfig = {
			...previous,
			roaming: true,
		};
		expect(modemNmConfigChanged(previous, roamingEnabled)).toBe(true);
	});
});

test("shouldDisconnectModemOnSave disconnects only active profiles on real changes", () => {
	expect(isNmConnectionActive(undefined)).toBe(false);
	expect(isNmConnectionActive([""])).toBe(false);
	expect(isNmConnectionActive(["   "])).toBe(false);
	expect(isNmConnectionActive(["activated"])).toBe(true);
	expect(isNmConnectionActive(["activating"])).toBe(true);

	expect(
		shouldDisconnectModemOnSave({
			nmConfigChanged: false,
			networkTypeChanged: false,
			connectionActive: true,
		}),
	).toBe(false);
	expect(
		shouldDisconnectModemOnSave({
			nmConfigChanged: true,
			networkTypeChanged: false,
			connectionActive: false,
		}),
	).toBe(false);
	expect(
		shouldDisconnectModemOnSave({
			nmConfigChanged: true,
			networkTypeChanged: false,
			connectionActive: true,
		}),
	).toBe(true);
	expect(
		shouldDisconnectModemOnSave({
			nmConfigChanged: false,
			networkTypeChanged: true,
			connectionActive: true,
		}),
	).toBe(true);
});
