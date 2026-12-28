import { expect, test } from "bun:test";
import { parseHTML } from "linkedom";
import {
	STREAMID_HISTORY_KEY,
	STREAMID_HISTORY_LIMIT,
	addStreamidToHistory,
	loadStreamidHistory,
	parseStreamidHistory,
	renderStreamidHistory,
	saveStreamidHistory,
} from "../src/modules/streaming/streamid-history.ts";

function fakeStorage() {
	const values = new Map<string, string>();
	return {
		values,
		storage: {
			getItem: (key: string) => values.get(key) ?? null,
			setItem: (key: string, value: string) => {
				values.set(key, value);
			},
		},
	};
}

test("parses saved history and ignores invalid entries", () => {
	expect(parseStreamidHistory(null)).toEqual([]);
	expect(parseStreamidHistory("not json")).toEqual([]);
	expect(parseStreamidHistory('{"stream":"x"}')).toEqual([]);
	expect(
		parseStreamidHistory(
			JSON.stringify([" live/a ", "live/a", "", "  ", 7, null, "live/b"]),
		),
	).toEqual([" live/a ", "live/a", "live/b"]);
});

test("history is capped at the configured limit", () => {
	const values = Array.from(
		{ length: STREAMID_HISTORY_LIMIT + 5 },
		(_, index) => `stream-${index}`,
	);
	expect(parseStreamidHistory(JSON.stringify(values))).toEqual(
		values.slice(0, STREAMID_HISTORY_LIMIT),
	);

	let history: Array<string> = [];
	for (const value of values) history = addStreamidToHistory(history, value);
	expect(history).toHaveLength(STREAMID_HISTORY_LIMIT);
	expect(history[0]).toBe(`stream-${STREAMID_HISTORY_LIMIT + 4}`);
});

test("adding a stream ID moves it to the front and ignores empty values", () => {
	const initial = ["live/a", "live/b"];
	expect(addStreamidToHistory(initial, "live/b")).toEqual(["live/b", "live/a"]);
	expect(addStreamidToHistory(initial, " live/c ")).toEqual([
		" live/c ",
		"live/a",
		"live/b",
	]);
	expect(addStreamidToHistory(initial, "")).toBe(initial);
	expect(addStreamidToHistory(initial, "   ")).toBe(initial);
});

test("loads and saves through the storage interface", () => {
	const { values, storage } = fakeStorage();
	expect(loadStreamidHistory(storage)).toEqual([]);
	saveStreamidHistory(["live/a"], storage);
	expect(values.get(STREAMID_HISTORY_KEY)).toBe('["live/a"]');
	expect(loadStreamidHistory(storage)).toEqual(["live/a"]);
});

test("renders options safely and hides the select when history is empty", () => {
	const select = parseHTML(
		"<html><body><select></select></body></html>",
	).document.querySelector("select") as unknown as HTMLSelectElement;

	renderStreamidHistory(select, ["live/a", "<img src=x onerror=alert(1)>"]);
	expect(select.classList.contains("d-none")).toBe(false);
	expect(select.children).toHaveLength(3);
	expect(select.children[0]?.textContent).toBe("Previous stream IDs…");
	expect((select.children[1] as HTMLOptionElement).value).toBe("live/a");
	expect((select.children[2] as HTMLOptionElement).value).toBe(
		"<img src=x onerror=alert(1)>",
	);
	expect(select.children[2]?.querySelector("img")).toBeNull();

	renderStreamidHistory(select, []);
	expect(select.classList.contains("d-none")).toBe(true);
	expect(select.children).toHaveLength(1);
	expect(select.children[0]?.textContent).toBe("No saved stream IDs");
});
