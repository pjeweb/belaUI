export const STREAMID_HISTORY_KEY = "srtStreamidHistory";
export const STREAMID_HISTORY_LIMIT = 20;

export type StreamidStorage = {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
};

export function parseStreamidHistory(raw: string | null | undefined) {
	if (!raw) return [];
	try {
		const parsed: unknown = JSON.parse(raw);
		if (!Array.isArray(parsed)) return [];
		const history: Array<string> = [];
		for (const entry of parsed) {
			if (typeof entry !== "string" || entry.trim() === "") continue;
			if (history.includes(entry)) continue;
			history.push(entry);
			if (history.length >= STREAMID_HISTORY_LIMIT) break;
		}
		return history;
	} catch (_) {
		return [];
	}
}

export function addStreamidToHistory(history: Array<string>, streamid: string) {
	if (streamid.trim() === "") return history;
	return [streamid, ...history.filter((entry) => entry !== streamid)].slice(
		0,
		STREAMID_HISTORY_LIMIT,
	);
}

export function loadStreamidHistory(storage: StreamidStorage) {
	return parseStreamidHistory(storage.getItem(STREAMID_HISTORY_KEY));
}

export function saveStreamidHistory(
	history: Array<string>,
	storage: StreamidStorage,
) {
	storage.setItem(STREAMID_HISTORY_KEY, JSON.stringify(history));
}

export function renderStreamidHistory(
	select: HTMLSelectElement,
	history: Array<string>,
) {
	const doc = select.ownerDocument;
	while (select.firstChild) select.removeChild(select.firstChild);

	const placeholder = doc.createElement("option");
	placeholder.value = "";
	placeholder.textContent =
		history.length > 0 ? "Previous stream IDs…" : "No saved stream IDs";
	select.appendChild(placeholder);

	for (const streamid of history) {
		const option = doc.createElement("option");
		option.value = streamid;
		option.textContent = streamid;
		select.appendChild(option);
	}

	placeholder.selected = true;
	select.classList.toggle("d-none", history.length === 0);
}
