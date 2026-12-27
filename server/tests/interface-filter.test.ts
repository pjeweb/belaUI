import { expect, test } from "bun:test";
import { isIgnoredInterfaceName } from "../modules/network/interface-filter.ts";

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
