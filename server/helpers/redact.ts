export const REDACTED = "<redacted>";

const sensitiveKeyPatterns = [
	/(^|_)(password|passphrase|psk)(_hash)?$/i,
	/(^|_)pass(_hash)?$/i,
	/(^|_)(token|secret|key)$/i,
	/(^|_)streamid$/i,
];

export function isSensitiveKey(key: string) {
	return sensitiveKeyPatterns.some((pattern) => pattern.test(key));
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
	if (value === null || typeof value !== "object" || Array.isArray(value))
		return false;
	const prototype = Object.getPrototypeOf(value);
	return prototype === Object.prototype || prototype === null;
}

function redactValue(value: unknown, seen: WeakSet<object>): unknown {
	if (Array.isArray(value)) {
		if (seen.has(value)) return "[Circular]";
		seen.add(value);
		try {
			return value.map((entry) => redactValue(entry, seen));
		} finally {
			seen.delete(value);
		}
	}
	if (!isPlainObject(value)) return value;
	if (seen.has(value)) return "[Circular]";

	seen.add(value);
	try {
		const copy: Record<string, unknown> = {};
		for (const [key, entry] of Object.entries(value)) {
			const redacted = isSensitiveKey(key)
				? REDACTED
				: redactValue(entry, seen);
			Object.defineProperty(copy, key, {
				value: redacted,
				enumerable: true,
				writable: true,
				configurable: true,
			});
		}
		return copy;
	} finally {
		seen.delete(value);
	}
}

export function redactSecrets(value: unknown): unknown {
	return redactValue(value, new WeakSet<object>());
}
