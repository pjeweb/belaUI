import { expect, test } from "bun:test";
import {
	channelFromNM,
	getWifiChannelMap,
	isWifiChannelName,
	wifiChannels,
} from "../modules/wifi/wifi-channels.ts";

test("accepts only defined WiFi channel names", () => {
	for (const name of Object.keys(wifiChannels)) {
		expect(isWifiChannelName(name)).toBe(true);
	}
	for (const name of [
		"",
		"auto_60",
		"AUTO",
		"constructor",
		"toString",
		"__proto__",
		"hasOwnProperty",
		"valueOf",
	]) {
		expect(isWifiChannelName(name)).toBe(false);
	}
});

test("channel map ignores unknown and inherited property names", () => {
	const map = getWifiChannelMap(["auto", "constructor", "auto_24", "toString"]);
	expect(map).toEqual({
		auto: { name: wifiChannels.auto.name },
		auto_24: { name: wifiChannels.auto_24.name },
	});
});

test("maps NetworkManager band and channel to the channel name", () => {
	expect(channelFromNM("", "")).toBe("auto");
	expect(channelFromNM("bg", "")).toBe("auto_24");
	expect(channelFromNM("a", 0)).toBe("auto_50");
	expect(channelFromNM("unknown", "")).toBe("auto");
});
