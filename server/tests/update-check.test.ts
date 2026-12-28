import { expect, test } from "bun:test";
import { fileURLToPath } from "node:url";

test("update-check integration suite passes in isolation", async () => {
	const suite = fileURLToPath(
		new URL("../isolated-tests/update-check.test.ts", import.meta.url),
	);
	const child = Bun.spawn([process.execPath, "test", suite], {
		stdout: "pipe",
		stderr: "pipe",
	});
	const [exitCode, stdout, stderr] = await Promise.all([
		child.exited,
		new Response(child.stdout).text(),
		new Response(child.stderr).text(),
	]);
	const output = `${stdout}\n${stderr}`;
	if (exitCode !== 0) {
		throw new Error(
			`Isolated update-check tests failed (exit ${exitCode}):\n${output}`,
		);
	}
	expect(exitCode).toBe(0);
	expect(output).toMatch(/\b[1-9]\d* pass\b/);
});
