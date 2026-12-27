/*
  Network interfaces that must not be offered as bonding uplinks:
  loopback, container, l4tbr and VPN interfaces.
*/
const ignoredInterfacePrefixes = ["docker", "l4tbr", "wg", "tailscale"];

export function isIgnoredInterfaceName(name: string) {
	return (
		name === "lo" ||
		ignoredInterfacePrefixes.some((prefix) => name.startsWith(prefix))
	);
}
