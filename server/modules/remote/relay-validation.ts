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

import { validatePortNo } from "../../helpers/number.ts";

export type RelayCache = {
	bcrp_key?: string;
	servers: Record<
		string,
		{
			type: string;
			name: string;
			default?: true;
			addr: string;
			port: number;
			bcrp_port?: number;
		}
	>;
	accounts: Record<
		string,
		{
			name: string;
			ingest_key: string;
			disabled?: true;
		}
	>;
};

export type ValidateRemoteRelaysMessage = {
	relays: {
		bcrp_key?: unknown;
		servers: Record<
			string,
			{
				type?: unknown;
				name?: unknown;
				addr?: unknown;
				port?: unknown;
				bcrp_port?: unknown;
				default?: unknown;
			}
		>;
		accounts: Record<
			string,
			{
				name?: unknown;
				ingest_key?: unknown;
				disabled?: unknown;
			}
		>;
	};
};

function isPlainRecord(value: unknown): value is Record<string, unknown> {
	return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isSafeKey(key: string): boolean {
	return key !== "__proto__" && key !== "constructor" && key !== "prototype";
}

export function validateRemoteRelays(
	msg: ValidateRemoteRelaysMessage["relays"],
) {
	try {
		if (!isPlainRecord(msg) || !isPlainRecord(msg.servers)) return undefined;

		const servers = new Map<string, RelayCache["servers"][string]>();
		const accounts = new Map<string, RelayCache["accounts"][string]>();
		for (const r_id of Object.keys(msg.servers)) {
			if (!isSafeKey(r_id)) continue;
			const r = msg.servers[r_id];
			if (!isPlainRecord(r)) continue;

			if (
				r.type !== "srtla" ||
				typeof r.name !== "string" ||
				typeof r.addr !== "string"
			)
				continue;
			if (r.default && r.default !== true) continue;

			const port = validatePortNo(r.port as string);
			if (!port) continue;
			const probePort =
				r.bcrp_port === undefined
					? undefined
					: validatePortNo(r.bcrp_port as string);
			if (r.bcrp_port !== undefined && !probePort) continue;

			const entry: RelayCache["servers"][string] = {
				type: r.type,
				name: r.name,
				addr: r.addr,
				port: port,
			};
			if (r.default) entry.default = true;
			if (probePort) entry.bcrp_port = probePort;
			servers.set(r_id, entry);
		}

		if (isPlainRecord(msg.accounts)) {
			for (const a_id of Object.keys(msg.accounts)) {
				if (!isSafeKey(a_id)) continue;
				const a = msg.accounts[a_id];
				if (
					!isPlainRecord(a) ||
					typeof a.name !== "string" ||
					typeof a.ingest_key !== "string"
				)
					continue;

				const entry: RelayCache["accounts"][string] = {
					name: a.name,
					ingest_key: a.ingest_key,
				};
				if (a.disabled) entry.disabled = true;
				accounts.set(a_id, entry);
			}
		}

		const out: RelayCache = {
			servers: Object.assign(Object.create(null), Object.fromEntries(servers)),
			accounts: Object.assign(
				Object.create(null),
				Object.fromEntries(accounts),
			),
		};

		if (msg.bcrp_key !== undefined) {
			if (typeof msg.bcrp_key !== "string") return;
			out.bcrp_key = msg.bcrp_key;
		}
		if (servers.size < 1) return;

		return out;
	} catch (err) {
		return undefined;
	}
}
