import { test } from "node:test";
import assert from "node:assert/strict";
import { checkHealth } from "../src/core/health.ts";
import { testDb } from "./helpers.ts";

const env = { ADAPTERS: "discord,telegram,slack", DISCORD_TOKEN: "secret-token" };
const answers = (status: number) => (async () => new Response("{}", { status })) as typeof fetch;

test("health checks", async (t) => {
  await t.test("is ok when everything answers, and lists only what is set up", async () => {
    const health = await checkHealth(testDb().db, env, answers(200));
    assert.equal(health.status, "ok");
    assert.deepEqual(health.checks.map((c) => c.name), ["Database", "Discord delivery"]);
  });

  await t.test("is degraded when a token is rejected, without leaking it", async () => {
    const health = await checkHealth(testDb().db, env, answers(401));
    assert.equal(health.status, "degraded");
    assert.equal(health.checks[1]?.ok, false);
    assert.ok(!JSON.stringify(health).includes("secret-token"));
  });

  await t.test("a call that throws counts as down", async () => {
    const health = await checkHealth(testDb().db, env, (async () => {
      throw new Error("secret-token");
    }) as typeof fetch);
    assert.equal(health.status, "degraded");
    assert.ok(!JSON.stringify(health).includes("secret-token"));
  });
});
