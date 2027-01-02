import assert from "node:assert/strict";
import { describe, it } from "mocha";
import { shouldRefreshSyrAccessMode, SYR_FACTORY_ACCESS_MODE_REFRESH_INTERVAL_MS } from "./accessModeSession";

describe("accessModeSession", () => {
	it("sets FACTORY access mode when no successful request has been recorded", () => {
		assert.equal(shouldRefreshSyrAccessMode("factory", undefined, 10_000), true);
	});

	it("reuses FACTORY access mode until the 30-minute refresh interval expires", () => {
		const lastSetAt = 10_000;
		assert.equal(
			shouldRefreshSyrAccessMode(
				"factory",
				lastSetAt,
				lastSetAt + SYR_FACTORY_ACCESS_MODE_REFRESH_INTERVAL_MS - 1,
			),
			false,
		);
		assert.equal(
			shouldRefreshSyrAccessMode("factory", lastSetAt, lastSetAt + SYR_FACTORY_ACCESS_MODE_REFRESH_INTERVAL_MS),
			true,
		);
	});

	it("sets SERVICE access mode before every poll", () => {
		assert.equal(shouldRefreshSyrAccessMode("service", 10_000, 10_001), true);
		assert.equal(shouldRefreshSyrAccessMode("service", 10_000, 10_000 + 60 * 60 * 1_000), true);
	});

	it("refreshes FACTORY access mode if the system clock moves backwards", () => {
		assert.equal(shouldRefreshSyrAccessMode("factory", 20_000, 19_999), true);
	});
});
