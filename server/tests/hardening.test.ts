import { expect, test } from "bun:test";
import { REDACTED, redactSecrets } from "../helpers/redact.ts";
import {
	getGsmOperatorName,
	parseGsmOperatorsCache,
} from "../modules/modems/gsm-operators-cache.ts";
import { mmConvertAccessTech } from "../modules/modems/mmcli.ts";
import { validateRemoteRelays } from "../modules/remote/relay-validation.ts";

test("mmConvertAccessTech ignores prototype-chain names", () => {
	expect(mmConvertAccessTech(["constructor", "toString", "__proto__"])).toBe(
		"constructor",
	);
	expect(mmConvertAccessTech(["constructor", "lte"])).toBe("4G");
	expect(mmConvertAccessTech(["lte", "5gnr"])).toBe("5G");
});

test("parseGsmOperatorsCache and getGsmOperatorName ignore inherited and invalid entries", () => {
	const parsed = parseGsmOperatorsCache(
		'{"26201":"Telekom","bad":42,"__proto__":"polluted"}',
	);
	expect(Object.getPrototypeOf(parsed)).toBeNull();
	expect(parsed["26201"]).toBe("Telekom");
	expect(parsed.bad).toBeUndefined();
	expect(getGsmOperatorName("constructor")).toBeUndefined();
	expect(getGsmOperatorName("toString")).toBeUndefined();
});

test("validateRemoteRelays handles malformed maps and prototype-chain keys safely", () => {
	expect(validateRemoteRelays(null as never)).toBeUndefined();
	const payload = JSON.parse(
		`{"servers":{"primary":{"type":"srtla","name":"Primary","addr":"192.0.2.10","port":5000},"__proto__":{"type":"srtla","name":"Bad","addr":"192.0.2.11","port":5000},"constructor":{"type":"srtla","name":"Bad","addr":"192.0.2.12","port":5000},"prototype":{"type":"srtla","name":"Bad","addr":"192.0.2.13","port":5000}},"accounts":{"main":{"name":"Main","ingest_key":"key-1"},"__proto__":{"name":"Bad","ingest_key":"bad-key"},"constructor":{"name":"Bad","ingest_key":"bad-key"},"prototype":{"name":"Bad","ingest_key":"bad-key"}}}`,
	);
	const validated = validateRemoteRelays(payload);
	expect(validated).toBeDefined();
	expect(Object.keys(validated?.servers ?? {})).toEqual(["primary"]);
	expect(Object.keys(validated?.accounts ?? {})).toEqual(["main"]);
});

test("redactSecrets handles circular objects and preserves shared non-cyclic references", () => {
	const shared = { token: "secret-token", label: "ok" };
	const root: Record<string, unknown> = {
		first: shared,
		second: shared,
	};
	root.self = root;

	const redacted = redactSecrets(root) as Record<string, unknown>;
	expect(redacted.first).toEqual({ token: REDACTED, label: "ok" });
	expect(redacted.second).toEqual({ token: REDACTED, label: "ok" });
	expect(redacted.self).toBe("[Circular]");

	const arr: Array<unknown> = [{ password: "pw" }];
	arr.push(arr);
	expect(redactSecrets(arr)).toEqual([{ password: REDACTED }, "[Circular]"]);
});
