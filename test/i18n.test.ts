import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import en from "../src/i18n/en.json";

function files(dir: string): Array<string> {
	return readdirSync(dir).flatMap((n) => {
		const p = join(dir, n);
		if (statSync(p).isDirectory()) return n === "__tests__" ? [] : files(p);
		return /\.(ts|vue)$/.test(n) ? [p] : [];
	});
}

const lookup = (key: string): unknown => key.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], en);
const source = files(join(__dirname, "..", "src")).map((f) => readFileSync(f, "utf8")).join("\n");

const used = [
	// tr("x"), summary { key: "x" }, updateCheck's t("x") and full plugin keys.
	...[...source.matchAll(/\btr\(\s*"([\w.]+)"/g)].map((m) => m[1] as string),
	...[...source.matchAll(/\bkey:[^\n]*?"(summary\.\w+)"/g)].map((m) => m[1] as string),
	...[...source.matchAll(/"(summary\.\w+)"/g)].map((m) => m[1] as string),
	...[...source.matchAll(/\bt\("(\w+)"/g)].map((m) => `updates.${m[1]}`),
	...[...source.matchAll(/"plugins\.meshHistory\.([\w.]+)"/g)].map((m) => m[1] as string),
];
const prefixes = [...source.matchAll(/\btr\(`([\w.]*?)\.?\$\{/g)].map((m) => m[1] as string);

describe("i18n", () => {
	it("has every literal key used in the source", () => {
		expect(used.length).toBeGreaterThan(80);
		expect(used.filter((k) => typeof lookup(k) !== "string")).toEqual([]);
	});
	it("has a group for every computed key, with all its values", () => {
		expect(prefixes.length).toBeGreaterThan(5);
		for (const p of prefixes) expect(typeof lookup(p), p).toBe("object");
		const need = [
			...["library", "compare", "repeat", "trend", "auto", "about"].map((v) => `tabs.${v}`),
			...["corrupt", "newer"].map((v) => `index.${v}`),
			...["system", "history"].map((v) => `library.folder.${v}`),
			...["header", "modified", "filename", "unknown"].map((v) => `library.date.${v}`),
			...["save", "user", "filename", "none"].map((v) => `library.bedSource.${v}`),
			...["axes", "noOverlap", "noCommonPoints", "tooFew"].map((v) => `failure.${v}`),
			...["date", "temp"].map((v) => `trend.x.${v}`),
			...["offset", "tiltX", "tiltY", "flatRms", "flatPv"].map((v) => `trend.metrics.${v}`),
			...["points", "spread"].map((v) => `trend.noFit.${v}`),
			...["title", "options", "offsetRemoved", "tiltRemoved", "none", "tilt", "summary"].map((v) => `report.${v}`),
		];
		expect(need.filter((k) => typeof lookup(k) !== "string")).toEqual([]);
	});
	it("has no vue-i18n special characters by accident", () => {
		expect(JSON.stringify(en)).not.toMatch(/[|@]/);
	});
});
