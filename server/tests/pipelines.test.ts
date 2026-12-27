import { expect, test } from "bun:test";
import {
	getPipelineList,
	initPipelines,
	searchPipelines,
} from "../modules/streaming/pipelines.ts";

initPipelines();

test("rejects inherited property names as pipeline IDs", () => {
	for (const id of [
		"constructor",
		"toString",
		"__proto__",
		"hasOwnProperty",
		"valueOf",
	]) {
		expect(searchPipelines(id)).toBeNull();
	}
	expect(searchPipelines("unknown-pipeline")).toBeNull();
});

test("finds pipelines discovered from the pipeline directory", () => {
	const ids = Object.keys(getPipelineList());
	expect(ids.length).toBeGreaterThan(0);
	for (const id of ids) {
		const pipeline = searchPipelines(id);
		expect(pipeline).not.toBeNull();
		expect(pipeline?.path).toBeTruthy();
	}
});
