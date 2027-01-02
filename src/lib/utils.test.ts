import assert from "node:assert/strict";
import { describe, it } from "mocha";
import { sanitizeLogMessage } from "./utils";

describe("sanitizeLogMessage", () => {
	it("replaces control characters and line separators", () => {
		assert.equal(
			sanitizeLogMessage("first\r\nsecond\u0085third\u2028fourth"),
			"first second third fourth",
		);
	});

	it("limits the output length without splitting Unicode characters", () => {
		assert.equal(sanitizeLogMessage("A😀BC", 2), "A😀…");
	});
});
