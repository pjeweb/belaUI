import fs from "node:fs";
import path from "node:path";

/*
  Network interfaces that must not be offered as bonding uplinks:
  loopback, container, l4tbr and VPN interfaces.
*/
const ignoredInterfacePrefixes = ["docker", "l4tbr", "wg", "tailscale"];
const safeIfnamePattern = /^[A-Za-z0-9_.-]+$/;

export function isIgnoredInterfaceName(name: string) {
	return (
		name === "lo" ||
		ignoredInterfacePrefixes.some((prefix) => name.startsWith(prefix))
	);
}

export function isWifiInterfaceName(
	name: string,
	sysNetDir = "/sys/class/net",
): boolean {
	if (/^wl/.test(name)) return true;
	if (!name || name === "." || name === ".." || !safeIfnamePattern.test(name)) {
		return false;
	}
	return fs.existsSync(path.join(sysNetDir, name, "phy80211"));
}
