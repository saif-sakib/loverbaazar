import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { deployRender, verifyAPI, fingerprint, promote, versionFromDeployments, readCurrentVersion, describeProviderError } from "./release-provider.mjs";

const commit = "a".repeat(40);
const pause = async () => {};

test("Render receives the exact commit and rejects an incompatible service before deployment", async () => {
  let sent;
  const fetchImpl = async (url, options) => {
    const path = new URL(url).pathname;
    if (options.method === "POST") {
      sent = JSON.parse(options.body);
      return Response.json({id:"dep-test"});
    }
    if (path.endsWith("/dep-test")) return Response.json({status:"live",commit:{id:commit}});
    return Response.json({autoDeploy:"no",serviceDetails:{plan:"free"}});
  };
  assert.equal(await deployRender("srv-test","fixture",commit,{fetchImpl,pause}),"dep-test");
  assert.deepEqual(sent,{commitId:commit});
  await assert.rejects(deployRender("srv-test","fixture",commit,{pause,fetchImpl: async (_,options) => {
    assert.notEqual(options.method,"POST");
    return Response.json({autoDeploy:"yes",serviceDetails:{plan:"free"}});
  }}), /Auto-Deploy Off/);
});

test("failed health, stale revision or sleeping origin never pass the readiness gate", async () => {
  const inputs = [new Response("loading",{status:503}), Response.json({ready:true,version:"old"}), Response.json({ready:false,version:commit})];
  await assert.rejects(verifyAPI("https://store.test",commit,{attempts:3,pause,fetchImpl:async () => inputs.shift()}),/readiness/);
  await verifyAPI("https://store.test",commit,{attempts:1,pause,fetchImpl:async () => Response.json({ready:true,version:commit})});
});

test("failed promotion restores the previous version only when the candidate still owns traffic", async () => {
  let active = "prior", rolledBack = 0;
  const scenario = {
    previous:"prior", candidate:"next", current:async () => active, deploy:async value => {active=value},
    rollback:async value => {active=value;rolledBack++}, verify:async () => {throw new Error("unavailable")},
  };
  await assert.rejects(promote(scenario),/Previous Worker version restored/);
  assert.equal(active,"prior");
  assert.equal(rolledBack,1);
  await assert.rejects(promote({...scenario, verify:async () => {active="external";throw new Error("changed")}}),/promotion was not confirmed/);
  assert.equal(active,"external");
  assert.equal(rolledBack,1);
  await assert.rejects(promote(scenario),/changed while the candidate/);
});

test("artifact fingerprint is stable, ignores its own manifest and changes with assets", async () => {
  const dir = await mkdtemp(join(tmpdir(),"lb-artifact-test-"));
  try {
    await writeFile(join(dir,"index.html"),"one");
    const first = await fingerprint(dir);
    await writeFile(join(dir,"release.json"),"metadata");
    assert.equal(await fingerprint(dir),first);
    await writeFile(join(dir,"index.html"),"two");
    assert.notEqual(await fingerprint(dir),first);
  } finally { await rm(dir,{recursive:true,force:true}); }
});

test("read the latest Wrangler deployment and reject a split rollout", () => {
  const old = "a".repeat(8) + "-aaaa-aaaa-aaaa-" + "a".repeat(12);
  const current = "b".repeat(8) + "-bbbb-bbbb-bbbb-" + "b".repeat(12);
  const deploy = id => ({versions:[{version_id: id,percentage:100}]});
  assert.equal(versionFromDeployments([deploy(old),deploy(current)]),current);
  assert.throws(() => versionFromDeployments([deploy(old),{versions:[{version_id:current,percentage:50}]}]),/100%/);
});

test("transient deploy failures retry with backoff and succeed without spurious rollback", async () => {
  let active = "prior", deployCalls = 0, verifyCalls = 0, rollbackCalls = 0;
  const pauses = [], reports = [];
  await promote({
    previous: "prior",
    candidate: "next",
    current: async () => active,
    deploy: async value => {
      deployCalls++;
      if (deployCalls === 1) {
        const err = new Error("Command failed: wrangler versions deploy --secret");
        err.cmd = "wrangler --secret-arg";
        err.code = 1;
        err.stderr = "\x1b[31m[ERROR]\x1b[0m A request to the Cloudflare API (/accounts/acct1234567890abcdef1234567890abcd/workers/scripts/loverbaazar/deployments) failed.\n\n  Upstream timeout [code: 10013]\n  POST /accounts/acct1234567890abcdef1234567890abcd/deployments -> 502 Bad Gateway\n  Cloudflare Ray ID: 8f1234abcd567890-SIN\n";
        throw err;
      }
      active = value;
    },
    rollback: async () => { rollbackCalls++; },
    verify: async () => { verifyCalls++; },
    deployAttempts: 3,
    deployDelayMS: 100,
    pause: async ms => { pauses.push(ms); },
    report: line => { reports.push(line); },
  });
  assert.equal(deployCalls, 2);
  assert.equal(verifyCalls, 1);
  assert.equal(rollbackCalls, 0);
  assert.equal(active, "next");
  assert.deepEqual(pauses, [100]);
  assert.equal(reports.length, 1);
  assert.match(reports[0], /attempt 1\/3 failed: exit 1; CF code 10013; HTTP 502 Bad Gateway; Ray ID 8f1234abcd567890-SIN/);
  assert.doesNotMatch(reports[0], /--secret-arg|acct1234567890abcdef1234567890abcd/);
});

test("promote skips re-deploying and keeps rollback guard when candidate activates despite deploy error", async () => {
  let active = "prior", deployCalls = 0, verifyCalls = 0, rollbackCalls = 0;
  const reports = [];
  await promote({
    previous: "prior",
    candidate: "next",
    current: async () => active,
    deploy: async value => {
      deployCalls++;
      active = value;
      throw Object.assign(new Error("post-deploy settings sync failed"), { code: 1, stderr: "[ERROR] Sync failed" });
    },
    rollback: async value => { active = value; rollbackCalls++; },
    verify: async () => { verifyCalls++; },
    report: line => { reports.push(line); },
  });
  assert.equal(deployCalls, 1);
  assert.equal(verifyCalls, 1);
  assert.equal(rollbackCalls, 0);
  assert.match(reports.join("\n"), /active despite the deploy error/);

  let reads = 0;
  active = "prior";
  deployCalls = 0;
  verifyCalls = 0;
  rollbackCalls = 0;
  const delayedReports = [];
  await assert.rejects(promote({
    previous: "prior",
    candidate: "next",
    current: async () => (rollbackCalls > 0 ? active : ++reads >= 3 ? "next" : "prior"),
    deploy: async () => {
      deployCalls++;
      throw Object.assign(new Error("timeout"), { code: 1, stderr: "[ERROR] Request timed out" });
    },
    rollback: async value => { active = value; rollbackCalls++; },
    verify: async () => {
      verifyCalls++;
      throw new Error("stale release");
    },
    deployAttempts: 3,
    deployDelayMS: 10,
    pause: async () => {},
    report: line => { delayedReports.push(line); },
  }), /Previous Worker version restored/);
  assert.equal(deployCalls, 1);
  assert.equal(verifyCalls, 1);
  assert.equal(rollbackCalls, 1);
  assert.equal(active, "prior");
  assert.match(delayedReports.join("\n"), /now reports the candidate version is active/);
});

test("promote stops immediately without retry or rollback when an external deployment takes over", async () => {
  let active = "prior", deployCalls = 0, rollbackCalls = 0;
  const pauses = [];
  await assert.rejects(promote({
    previous: "prior",
    candidate: "next",
    current: async () => active,
    deploy: async () => {
      deployCalls++;
      active = "external";
      throw Object.assign(new Error("conflict"), { code: 1, stderr: "[ERROR] Version conflict" });
    },
    rollback: async () => { rollbackCalls++; },
    verify: async () => {},
    deployAttempts: 3,
    pause: async ms => { pauses.push(ms); },
  }), /Cloudflare promotion was not confirmed/);
  assert.equal(deployCalls, 1);
  assert.equal(rollbackCalls, 0);
  assert.deepEqual(pauses, []);
});

test("promote fails after exhausting deploy retries and reports each failure", async () => {
  let deployCalls = 0, verifyCalls = 0;
  const pauses = [], reports = [];
  await assert.rejects(promote({
    previous: "prior",
    candidate: "next",
    current: async () => "prior",
    deploy: async () => {
      deployCalls++;
      throw Object.assign(new Error("unavailable"), { code: 1, stderr: "[ERROR] API unavailable [code: 10013]" });
    },
    rollback: async () => {},
    verify: async () => { verifyCalls++; },
    deployAttempts: 3,
    deployDelayMS: 50,
    pause: async ms => { pauses.push(ms); },
    report: line => { reports.push(line); },
  }), /Cloudflare promotion was not confirmed/);
  assert.equal(deployCalls, 3);
  assert.equal(verifyCalls, 0);
  assert.deepEqual(pauses, [50, 100]);
  assert.equal(reports.length, 3);
});

test("readCurrentVersion retries transient list failures while rejecting split rollouts immediately", async () => {
  const versionId = "c".repeat(8) + "-cccc-cccc-cccc-" + "c".repeat(12);
  let calls = 0;
  const pauses = [], reports = [];
  const resolved = await readCurrentVersion(async () => {
    if (++calls === 1) throw Object.assign(new Error("transient"), { code: 1, stderr: "[ERROR] Temporary error" });
    return [{ versions: [{ version_id: versionId, percentage: 100 }] }];
  }, { attempts: 3, delayMS: 25, pause: async ms => { pauses.push(ms); }, report: line => { reports.push(line); } });
  assert.equal(resolved, versionId);
  assert.equal(calls, 2);
  assert.deepEqual(pauses, [25]);
  assert.equal(reports.length, 1);

  let splitCalls = 0;
  await assert.rejects(readCurrentVersion(async () => {
    splitCalls++;
    return [{ versions: [{ version_id: versionId, percentage: 50 }] }];
  }, { attempts: 3, pause }), /100%/);
  assert.equal(splitCalls, 1);
});

test("describeProviderError extracts diagnostics while redacting secrets, paths, tokens and HTML", () => {
  const secretToken = "cf_token_secret_value_for_testing_12345";
  const secretAccount = "acct99998888777766665555444433332222";
  const childErr = {
    cmd: `node wrangler.js --token ${secretToken}`,
    code: 1,
    stderr: [
      `\x1b[31m✘ [ERROR]\x1b[0m A request to https://user:pass@api.example.com/accounts/${secretAccount}/workers failed with Bearer supersecrettoken.`,
      "",
      `  Authentication error [code: 10000] token=${secretToken} rawOpaque=${"X".repeat(36)}`,
      "  To learn more about this error, visit: https://developers.cloudflare.com/workers/",
      "  POST /accounts/other_account_id_123/workers/scripts/loverbaazar/deployments -> 403 Forbidden",
      "  Cloudflare Ray ID: 9a8b7c6d5e4f3a2b-DAC",
      "  Logs were written to \"/tmp/wrangler.log\"",
    ].join("\n"),
    stdout: "",
  };
  const summary = describeProviderError(childErr, [secretToken, secretAccount]);
  assert.match(summary, /^exit 1; CF code 10000; HTTP 403 Forbidden; Ray ID 9a8b7c6d5e4f3a2b-DAC;/);
  assert.match(summary, /<redacted-url>/);
  assert.match(summary, /Bearer <redacted>/);
  assert.doesNotMatch(summary, new RegExp(`${secretToken}|${secretAccount}|user:pass|supersecrettoken|wrangler\\.js|${"X".repeat(32)}`));

  const htmlChildErr = {
    cmd: "node wrangler.js",
    code: 1,
    stderr: [
      "[ERROR] Received a malformed response from the API",
      "  <!DOCTYPE html><html><head><title>502 Bad Gateway</title></head><body><h1>502</h1></body></html>",
      "  POST /accounts/abc/deployments -> 502 Bad Gateway",
      "  Cloudflare Ray ID: 1122334455667788",
    ].join("\n"),
  };
  const htmlSummary = describeProviderError(htmlChildErr, []);
  assert.equal(htmlSummary, "exit 1; HTTP 502 Bad Gateway; Ray ID 1122334455667788; Received a malformed response from the API");
  assert.doesNotMatch(htmlSummary, /<!DOCTYPE|<html|502 Bad Gateway<\/title>/i);

  assert.equal(describeProviderError(new Error("<!DOCTYPE html><html>oops</html>"), []), "provider returned HTML error");
  const timeoutErr = new DOMException("The operation was aborted due to timeout", "TimeoutError");
  assert.equal(describeProviderError(timeoutErr, []), "TimeoutError");
  const fetchErr = Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNRESET" } });
  assert.equal(describeProviderError(fetchErr, []), "TypeError (ECONNRESET)");
});
