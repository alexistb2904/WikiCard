import assert from "node:assert/strict";
import test from "node:test";
import { validateNewPassword } from "../src/lib/password-reset.ts";

test("reset form rejects a short or mismatched password before posting", () => {
	assert.match(validateNewPassword("short", "short") ?? "", /10 caractères/);
	assert.match(validateNewPassword("long-password", "different-password") ?? "", /correspondent pas/);
	assert.equal(validateNewPassword("long-password", "long-password"), null);
});
