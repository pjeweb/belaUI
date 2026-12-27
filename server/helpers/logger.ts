import winston from "winston";
import { isSensitiveKey, REDACTED, redactSecrets } from "./redact.ts";

const preservedLogKeys = new Set(["level", "message", "timestamp", "ms"]);
const splatSymbol = Symbol.for("splat");

export function redactLogInfo<T extends object>(info: T): T {
	const record = info as unknown as Record<string | symbol, unknown>;
	for (const key of Object.keys(record)) {
		if (preservedLogKeys.has(key)) continue;
		record[key] = isSensitiveKey(key) ? REDACTED : redactSecrets(record[key]);
	}
	const splat = record[splatSymbol];
	if (Array.isArray(splat)) {
		record[splatSymbol] = splat.map(redactSecrets);
	}
	return info;
}

export const logger = winston.createLogger({
	format: winston.format.combine(
		winston.format((info) => redactLogInfo(info))(),
		winston.format.simple(),
	),
	defaultMeta: {},
	transports: [
		new winston.transports.Console({ level: "warn" }),
		new winston.transports.File({
			filename: "debug.log",
			level: "debug",
		}),
	],
});
