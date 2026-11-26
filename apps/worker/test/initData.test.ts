import { test } from "node:test";
import assert from "node:assert/strict";
import { validateInitData } from "../src/lib/initData.ts";
import { hmacSha256, toHex, callbackToken } from "../src/lib/crypto.ts";

const BOT = "123456:TEST-TOKEN";

async function sign(fields: Record<string, string>): Promise<string> {
  const check = Object.keys(fields).sort().map((k) => `${k}=${fields[k]}`).join("\n");
  const secret = await hmacSha256("WebAppData", BOT);
  const hash = toHex(await hmacSha256(secret, check));
  return new URLSearchParams({ ...fields, hash }).toString();
}

test("valid initData returns the user", async () => {
  const now = Date.now();
  const data = await sign({ auth_date: String(Math.floor(now / 1000)), query_id: "q", user: JSON.stringify({ id: 42, first_name: "Мария" }) });
  const u = await validateInitData(data, BOT, 3600, now);
  assert.equal(u?.id, 42);
});

test("tampered, foreign or expired initData is rejected", async () => {
  const now = Date.now();
  const data = await sign({ auth_date: String(Math.floor(now / 1000)), user: JSON.stringify({ id: 42 }) });
  assert.equal(await validateInitData(data.replace("42", "43"), BOT, 3600, now), null);
  assert.equal(await validateInitData(data, "999:OTHER", 3600, now), null);
  assert.equal(await validateInitData(data, BOT, 3600, now + 2 * 3600 * 1000), null);
  assert.equal(await validateInitData("", BOT), null);
});

test("callback tokens differ per job", async () => {
  assert.notEqual(await callbackToken("s", "a"), await callbackToken("s", "b"));
  assert.equal(await callbackToken("s", "a"), await callbackToken("s", "a"));
});
