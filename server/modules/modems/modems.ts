/*
    belaUI - web UI for the BELABOX project
    Copyright (C) 2020-2022 BELABOX project

    This program is free software: you can redistribute it and/or modify
    it under the terms of the GNU General Public License as published by
    the Free Software Foundation, either version 3 of the License, or
    (at your option) any later version.

    This program is distributed in the hope that it will be useful,
    but WITHOUT ANY WARRANTY; without even the implied warranty of
    MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
    GNU General Public License for more details.
    You should have received a copy of the GNU General Public License
    along with this program.  If not, see <https://www.gnu.org/licenses/>.
*/

/*
  ModemManager / NetworkManager based modem management
*/

import type WebSocket from "ws";

import { logger } from "../../helpers/logger.ts";
import { extractMessage } from "../../helpers/types.ts";

import {
	type ConnectionUUID,
	nmConnGetFields,
	nmConnSetFields,
	nmDisconnect,
} from "../network/network-manager.ts";

import { setGsmOperatorName } from "./gsm-operators-cache.ts";
import { mmSetNetworkTypes } from "./mmcli.ts";
import { modemNetworkScan } from "./modem-network-scan.ts";
import {
	isNmConnectionActive,
	modemNmConfigChanged,
	shouldDisconnectModemOnSave,
} from "./modem-reconnect.ts";
import { broadcastModems } from "./modem-status.ts";
import { sanitizeModemConfigForNetworkManager } from "./modem-update-loop.ts";
import { getModem, type ModemConfig } from "./modems-state.ts";

type ModemConfigMessage = {
	config: {
		device: number | string;
		roaming?: boolean;
		autoconfig?: boolean;
		apn?: unknown;
		username?: unknown;
		password?: unknown;
		network?: unknown;
		network_type?: unknown;
	};
};

type ModemScanMessage = {
	scan: {
		device: string;
	};
};

export type ModemsMessage = {
	modems: ModemConfigMessage | ModemScanMessage;
};

async function updateModemConnection(
	connectionUuid: ConnectionUUID,
	config: ModemConfig,
) {
	// This also modifies config in place to clear apn/username/password if autoconfig is set
	const nmConfig = sanitizeModemConfigForNetworkManager(config);

	return await nmConnSetFields(connectionUuid, nmConfig);
}

async function handleModemConfig(
	_conn: WebSocket,
	msg: ModemConfigMessage["config"],
) {
	if (msg.device === undefined || msg.device === null || msg.device === "") {
		logger.info("Ignoring modem config for unknown modem (no id)");
		return;
	}
	const rawDevice = String(msg.device);
	const deviceId = Number.parseInt(rawDevice, 10);
	if (
		!Number.isInteger(deviceId) ||
		deviceId < 0 ||
		String(deviceId) !== rawDevice
	) {
		logger.info("Ignoring modem config for invalid modem id");
		return;
	}

	const modem = getModem(deviceId);
	if (!modem) {
		logger.info(`Ignoring modem config for unknown modem ${deviceId}`);
		return;
	}

	if (!modem.config || !modem.config.conn) {
		logger.info(`Ignoring modem config for unconfigured modem ${deviceId}`);
		logger.debug("Modem config", modem.config);
		return;
	}

	const connUuid = modem.config.conn;
	if (!connUuid) {
		logger.info(
			`Ignoring modem config for modem ${deviceId} with no connection UUID`,
		);
		return;
	}

	// Ensure the configuration message has all the required fields
	if (
		(msg.roaming !== true && msg.roaming !== false) ||
		(msg.autoconfig !== true && msg.autoconfig !== false) ||
		typeof msg.apn !== "string" ||
		typeof msg.username !== "string" ||
		typeof msg.password !== "string" ||
		typeof msg.network !== "string" ||
		typeof msg.network_type !== "string"
	) {
		logger.error(`Received invalid configuration for modem ${deviceId}`);
		logger.debug("Invalid configuration message", msg);
		return;
	}

	// Ensure the selected network type is supported
	const networkType = Object.hasOwn(
		modem.network_type.supported,
		msg.network_type,
	)
		? modem.network_type.supported[msg.network_type]
		: undefined;
	if (!networkType) {
		const safeNetworkType = msg.network_type.replace(/[\r\n]/g, "");
		logger.error(
			`Received invalid network type ${safeNetworkType} for modem ${deviceId}`,
		);
		return;
	}

	// Only allow automatic network selection, the network previously saved, or a network included in the scan results
	const availableNetwork =
		msg.network &&
		msg.network !== "" &&
		modem.available_networks &&
		Object.hasOwn(modem.available_networks, msg.network)
			? modem.available_networks[msg.network]
			: undefined;
	if (
		msg.network &&
		msg.network !== "" &&
		msg.network !== modem.config.network &&
		!availableNetwork
	) {
		const safeNetwork = msg.network.replace(/[\r\n]/g, "");
		logger.warn(
			`Received unavailable network ${safeNetwork} for modem ${deviceId}`,
		);
		return;
	}

	// If a new network is selected, write it to the GSM operators cache
	if (availableNetwork) {
		setGsmOperatorName(msg.network, availableNetwork.name);
	}

	// Temporary config that we'll attempt to write
	const previousConfig: ModemConfig = { ...modem.config };
	const updatedConfig: ModemConfig = {
		autoconfig: msg.autoconfig,
		apn: msg.apn,
		username: msg.username,
		password: msg.password,
		roaming: msg.roaming,
		network: msg.network,
	};
	const nmConfigChanged = modemNmConfigChanged(previousConfig, updatedConfig);
	const networkTypeChanged = msg.network_type !== modem.network_type.active;

	let nmConfigApplied = false;
	if (nmConfigChanged) {
		const result = await updateModemConnection(connUuid, updatedConfig);
		if (result) {
			// This preserves the 'conn' UUID value
			Object.assign(modem.config, updatedConfig);
			nmConfigApplied = true;
		} else {
			logger.error(
				`Failed to update NM connection ${modem.config.conn} for modem ${deviceId} to:`,
			);
			logger.debug("Failed modem config update", updatedConfig);
		}
	}

	// Only disconnect when NetworkManager holds the profile and effective settings changed
	const connectionActive =
		nmConfigApplied || networkTypeChanged
			? isNmConnectionActive(
					await nmConnGetFields(connUuid, ["GENERAL.STATE"] as const),
				)
			: false;
	const shouldDisconnect = shouldDisconnectModemOnSave({
		nmConfigChanged: nmConfigApplied,
		networkTypeChanged,
		connectionActive,
	});

	if (shouldDisconnect || networkTypeChanged) {
		modem.inhibit = true;
		try {
			if (shouldDisconnect) {
				await nmDisconnect(connUuid);
			}

			if (networkTypeChanged) {
				const result = await mmSetNetworkTypes(
					deviceId,
					networkType.allowed,
					networkType.preferred,
				);
				if (result) {
					modem.network_type.active = msg.network_type;
				}
			}
		} finally {
			modem.inhibit = undefined;
		}
	}

	// Send the updated settings to the clients
	broadcastModems({ [deviceId]: true });
}

async function handleModemScan(
	_conn: WebSocket,
	msg: ModemScanMessage["scan"],
) {
	const modemId = Number.parseInt(msg.device, 10);
	if (!msg || !getModem(modemId)) return;

	await modemNetworkScan(modemId);
}

export function handleModems(conn: WebSocket, msg: ModemsMessage["modems"]) {
	for (const type in msg) {
		switch (type) {
			case "config":
				handleModemConfig(
					conn,
					extractMessage<ModemConfigMessage, typeof type>(msg, type),
				);
				break;
			case "scan":
				handleModemScan(
					conn,
					extractMessage<ModemScanMessage, typeof type>(msg, type),
				);
				break;
		}
	}
}
