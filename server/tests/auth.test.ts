import { afterEach, expect, test } from "bun:test";
import type WebSocket from "ws";

import {
	handleLogout,
	isAuthedSocket,
	setPasswordHash,
	tryAuth,
} from "../modules/ui/auth.ts";
import { setSocketSenderId } from "../modules/ui/websocket-server.ts";

function fakeSocket() {
	const sent: Array<string> = [];
	return {
		sent,
		conn: {
			send: (message: string) => sent.push(message),
		} as unknown as WebSocket,
	};
}

function authReply(sent: Array<string>) {
	const reply = sent.find((message) => message.startsWith('{"auth"'));
	return reply ? JSON.parse(reply).auth : undefined;
}

afterEach(() => {
	setPasswordHash(undefined);
});

test("prototype-chain property names are not accepted as auth tokens", async () => {
	setPasswordHash("hash-is-present");

	for (const token of [
		"constructor",
		"toString",
		"__proto__",
		"hasOwnProperty",
		"valueOf",
	]) {
		const { conn, sent } = fakeSocket();
		await tryAuth(conn, { token, persistent_token: false });
		expect(isAuthedSocket(conn)).toBe(false);
		expect(authReply(sent)).toEqual({ success: false });
	}
});

test("malformed auth messages are rejected without throwing", async () => {
	setPasswordHash("hash-is-present");

	for (const msg of [null, "token", 42, {}, { password: 123 }, { token: 7 }]) {
		const { conn, sent } = fakeSocket();
		await tryAuth(conn, msg as never);
		expect(isAuthedSocket(conn)).toBe(false);
		expect(authReply(sent)).toEqual({ success: false });
	}
});

test("a wrong password is reported to local and relayed clients", async () => {
	setPasswordHash(
		Bun.password.hashSync("correct horse battery", {
			algorithm: "bcrypt",
			cost: 4,
		}),
	);

	for (const senderId of [undefined, "relayed-client"]) {
		const { conn, sent } = fakeSocket();
		if (senderId) setSocketSenderId(conn, senderId);
		await tryAuth(conn, { password: "wrong", persistent_token: false });
		expect(isAuthedSocket(conn)).toBe(false);
		expect(sent).toHaveLength(1);
		const reply = JSON.parse(sent[0] ?? "{}");
		expect(reply.id).toBe(senderId);
		expect(reply.notification.show[0]).toMatchObject({
			name: "auth",
			type: "error",
			msg: "Invalid password",
		});
	}
});

test("temporary tokens authenticate and logout revokes them", async () => {
	setPasswordHash(
		Bun.password.hashSync("correct horse battery", {
			algorithm: "bcrypt",
			cost: 4,
		}),
	);

	const first = fakeSocket();
	await tryAuth(first.conn, {
		password: "correct horse battery",
		persistent_token: false,
	});
	expect(isAuthedSocket(first.conn)).toBe(true);
	const token = authReply(first.sent)?.auth_token;
	expect(typeof token).toBe("string");

	const second = fakeSocket();
	await tryAuth(second.conn, { token, persistent_token: false });
	expect(isAuthedSocket(second.conn)).toBe(true);
	expect(authReply(second.sent)).toEqual({ success: true });

	handleLogout(second.conn);
	expect(isAuthedSocket(second.conn)).toBe(false);

	const third = fakeSocket();
	await tryAuth(third.conn, { token, persistent_token: false });
	expect(isAuthedSocket(third.conn)).toBe(false);
	expect(authReply(third.sent)).toEqual({ success: false });
});

test("wrong passwords do not authenticate", async () => {
	setPasswordHash(
		Bun.password.hashSync("correct horse battery", {
			algorithm: "bcrypt",
			cost: 4,
		}),
	);

	const { conn, sent } = fakeSocket();
	await tryAuth(conn, { password: "wrong", persistent_token: false });
	expect(isAuthedSocket(conn)).toBe(false);
	expect(authReply(sent)).toBeUndefined();
});
