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

export function redactSecrets(value: unknown): unknown {
	if (Array.isArray(value)) return value.map(redactSecrets);
	if (!isPlainObject(value)) return value;

	const copy: Record<string, unknown> = {};
	for (const [key, entry] of Object.entries(value)) {
		const redacted = isSensitiveKey(key) ? REDACTED : redactSecrets(entry);
		Object.defineProperty(copy, key, {
			value: redacted,
			enumerable: true,
			writable: true,
			configurable: true,
		});
	}
	return copy;
}
