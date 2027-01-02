import assert from "node:assert/strict";
import { describe, it } from "mocha";
import { shouldRefreshSyrAdm, SYR_ADM_REFRESH_INTERVAL_MS } from "./accessModeSession";

describe("accessModeSession", () => {
	it("sends ADM when no successful activation has been recorded", () => {
		assert.equal(shouldRefreshSyrAdm(undefined, 10_000), true);
	});

	it("reuses ADM/(2)f for 30 minutes", () => {
		const lastSetAt = 10_000;
		assert.equal(shouldRefreshSyrAdm(lastSetAt, lastSetAt + SYR_ADM_REFRESH_INTERVAL_MS - 1), false);
		assert.equal(shouldRefreshSyrAdm(lastSetAt, lastSetAt + SYR_ADM_REFRESH_INTERVAL_MS), true);
	});

	it("sends ADM again if the system clock moves backwards", () => {
		assert.equal(shouldRefreshSyrAdm(20_000, 19_999), true);
	});
});
