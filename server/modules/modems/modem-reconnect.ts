import type { NetworkManagerConnectionModemConfig } from "../network/network-manager.ts";
import { sanitizeModemConfigForNetworkManager } from "./modem-update-loop.ts";
import type { ModemConfig } from "./modems-state.ts";

export function normalizeModemNmFields(
	config: ModemConfig,
): NetworkManagerConnectionModemConfig {
	return sanitizeModemConfigForNetworkManager({ ...config });
}

export function modemNmConfigChanged(
	previous: ModemConfig,
	next: ModemConfig,
): boolean {
	const prevFields = normalizeModemNmFields(previous);
	const nextFields = normalizeModemNmFields(next);
	const keys = Object.keys(prevFields) as Array<
		keyof NetworkManagerConnectionModemConfig
	>;
	return keys.some((key) => prevFields[key] !== nextFields[key]);
}

export function isNmConnectionActive(
	generalState: ReadonlyArray<string> | undefined,
): boolean {
	return Boolean(generalState?.some((value) => value.trim() !== ""));
}

export function shouldDisconnectModemOnSave({
	nmConfigChanged,
	networkTypeChanged,
	connectionActive,
}: {
	nmConfigChanged: boolean;
	networkTypeChanged: boolean;
	connectionActive: boolean;
}): boolean {
	return connectionActive && (nmConfigChanged || networkTypeChanged);
}
