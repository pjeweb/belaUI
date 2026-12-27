import { expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
	isIgnoredInterfaceName,
	isWifiInterfaceName,
} from "../modules/network/interface-filter.ts";

test("ignores loopback, container and VPN interfaces", () => {
	for (const name of [
		"lo",
		"docker0",
		"docker_gwbridge",
		"l4tbr0",
		"wg0",
		"wg-home",
		"tailscale0",
	]) {
		expect(isIgnoredInterfaceName(name)).toBe(true);
	}
});

test("keeps physical, WiFi, USB and cellular interfaces", () => {
	for (const name of [
		"eth0",
		"enp1s0",
		"usb0",
		"wlan0",
		"wwan0",
		"wwan1",
		"br-lan",
		"rndis0",
	]) {
		expect(isIgnoredInterfaceName(name)).toBe(false);
	}
});

test("detects wl* and phy80211-backed wireless interfaces safely", () => {
	const sysNet = fs.mkdtempSync(path.join(os.tmpdir(), "belaui-sysnet-"));
	try {
		fs.mkdirSync(path.join(sysNet, "ra0", "phy80211"), { recursive: true });
		fs.mkdirSync(path.join(sysNet, "eth0"), { recursive: true });

		expect(isWifiInterfaceName("wlan0", sysNet)).toBe(true);
		expect(isWifiInterfaceName("wlx001122334455", sysNet)).toBe(true);
		expect(isWifiInterfaceName("wlp2s0", sysNet)).toBe(true);
		expect(isWifiInterfaceName("ra0", sysNet)).toBe(true);
		expect(isWifiInterfaceName("eth0", sysNet)).toBe(false);
		expect(isWifiInterfaceName("", sysNet)).toBe(false);
		expect(isWifiInterfaceName(".", sysNet)).toBe(false);
		expect(isWifiInterfaceName("..", sysNet)).toBe(false);
		expect(isWifiInterfaceName("../etc", sysNet)).toBe(false);
	} finally {
		fs.rmSync(sysNet, { recursive: true, force: true });
	}
});
