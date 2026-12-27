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

import { type Config, config as savedConfig } from "../config.ts";
import { getIsValidRelaySelection } from "../remote/remote-relays.ts";
import { hideError } from "../ui/error-message.ts";
import { ws } from "../ui/websocket.ts";
import { getPipelines } from "./pipelines.ts";
import {
	addStreamidToHistory,
	loadStreamidHistory,
	renderStreamidHistory,
	saveStreamidHistory,
} from "./streamid-history.ts";

let isStreaming = false;

export function setIsStreaming(status: boolean) {
	isStreaming = status;
}

export function getIsStreaming() {
	return isStreaming;
}

/* Start / stop */
function getConfig() {
	const maxBr = $("#bitrateSlider").slider("value");

	const config: Config = {};
	config.pipeline = (
		document.getElementById("pipelines") as HTMLInputElement
	).value;

	const pipelines = getPipelines();
	if (pipelines[config.pipeline].asrc) {
		config.asrc = (
			document.getElementById("audioSource") as HTMLInputElement
		).value;
	}
	if (pipelines[config.pipeline].acodec) {
		config.acodec = (
			document.getElementById("audioCodec") as HTMLInputElement
		).value;
	}
	config.delay = $("#delaySlider").slider("value");
	config.max_br = maxBr;
	config.srt_latency = $("#srtLatencySlider").slider("value");
	config.bitrate_overlay = $("#bitrateOverlay").prop("checked");

	const relayServer = String($("#relayServer").val());
	if (relayServer !== "manual") {
		config.relay_server = relayServer;
	} else {
		config.srtla_addr = String($("#srtlaAddr").val());
		config.srtla_port = String($("#srtlaPort").val());
	}

	const relayAccount = String($("#relayAccount").val());
	if (relayServer !== "manual" && relayAccount !== "manual") {
		config.relay_account = relayAccount;
	} else {
		config.srt_streamid = String($("#srtStreamid").val());
	}

	return config;
}

let streamidHistory: Array<string> = [];

function updateStreamidHistoryUi() {
	const select = document.getElementById(
		"srtStreamidHistory",
	) as HTMLSelectElement | null;
	if (select) renderStreamidHistory(select, streamidHistory);
}

function rememberStreamid(streamid: string) {
	const updated = addStreamidToHistory(streamidHistory, streamid);
	if (updated === streamidHistory) return;
	streamidHistory = updated;
	saveStreamidHistory(streamidHistory, window.localStorage);
	updateStreamidHistoryUi();
}

async function start() {
	hideError();

	const config = getConfig();
	if (config.srt_streamid) rememberStreamid(config.srt_streamid);
	ws?.send(JSON.stringify({ start: config }));
}

async function stop() {
	ws?.send(JSON.stringify({ stop: 0 }));
}

/* UI */
let startStopButtonIsEnabled: boolean | undefined;

export function updateButtonEnabledDisabled(isEnabled?: boolean) {
	if (isEnabled !== undefined) {
		startStopButtonIsEnabled = isEnabled;
	}
	const button = $("#startStop");
	button.prop(
		"disabled",
		!startStopButtonIsEnabled || !getIsValidRelaySelection(),
	);
}

export function updateButton({
	add,
	remove,
	text,
	enabled,
}: {
	add?: string;
	remove?: string;
	text: string;
	enabled: boolean;
}) {
	const button = document.getElementById("startStop");
	if (!button) return;

	if (add) button.classList.add(add);
	if (remove) button.classList.remove(remove);

	button.innerHTML = text;
	updateButtonEnabledDisabled(enabled);
}

export function initStreamingUi() {
	streamidHistory = loadStreamidHistory(window.localStorage);
	updateStreamidHistoryUi();
	const streamidHistorySelect = document.getElementById("srtStreamidHistory");
	streamidHistorySelect?.addEventListener("change", () => {
		const select = streamidHistorySelect as HTMLSelectElement;
		if (!select.value) return;
		const input = document.getElementById(
			"srtStreamid",
		) as HTMLInputElement | null;
		if (input) input.value = select.value;
		select.value = "";
	});

	$("#autoStart").on("change", function () {
		const checkbox = this as HTMLInputElement;
		if (
			checkbox.checked &&
			!confirm(
				"Enabling this option starts streaming automatically on power-up or reset, potentially at unintended times. Enable it only if this behavior is appropriate for this encoder.",
			)
		)
			checkbox.checked = false;
		$("#autoStartForm button[type=submit]").prop(
			"disabled",
			checkbox.checked === (savedConfig.autostart ?? false),
		);
	});
	$("#autoStartForm").on("submit", (event) => {
		event.preventDefault();
		ws?.send(
			JSON.stringify({
				config: { autostart: $("#autoStart").prop("checked") },
			}),
		);
	});

	/* UI event handlers */
	const button = document.getElementById("startStop");
	if (!button) return;

	button.addEventListener("click", () => {
		if (!getIsStreaming()) {
			updateButton({ text: "Starting...", enabled: false });
			start();
		} else {
			updateButton({ text: "Stopping...", enabled: false });
			stop();
		}
	});
}
