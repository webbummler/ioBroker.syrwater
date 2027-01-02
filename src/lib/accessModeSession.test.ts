import assert from "node:assert/strict";
import { describe, it } from "mocha";
import { shouldRefreshSyrAccessMode, SYR_ACCESS_MODE_REFRESH_INTERVAL_MS } from "./accessModeSession";

describe("accessModeSession", () => {
	it("sets the access mode when no successful request has been recorded", () => {
		assert.equal(shouldRefreshSyrAccessMode(undefined, 10_000), true);
	});

	it("reuses the access mode until the 30-minute refresh interval expires", () => {
		const lastSetAt = 10_000;
		assert.equal(shouldRefreshSyrAccessMode(lastSetAt, lastSetAt + SYR_ACCESS_MODE_REFRESH_INTERVAL_MS - 1), false);
		assert.equal(shouldRefreshSyrAccessMode(lastSetAt, lastSetAt + SYR_ACCESS_MODE_REFRESH_INTERVAL_MS), true);
	});

	it("refreshes the access mode if the system clock moves backwards", () => {
		assert.equal(shouldRefreshSyrAccessMode(20_000, 19_999), true);
	});
});
