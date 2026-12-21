// Offline proof using public policy node names and synthetic endpoints only.
const fs = require("node:fs");
const vm = require("node:vm");

const real = [
    "LXY-🇸🇬新加坡专线01|BGP|流媒体",
    "LXY-🇸🇬新加坡高速01|BGP|CTCUCM",
    "LXY-🇺🇸美国01|流媒体|0.1x",
    "LXY-🇺🇸美国03|流媒体|0.1x",
    "LXY-🇭🇰香港高速03|BGP|CMCU",
    "LDfree-bkup-美国",
    "TAG-🇭🇰 香港 01丨1x HK",
    "TAG-🇸🇬 新加坡 03丨1x SG",
    "TAG-🇰🇷 韩国家宽 01丨5x KR",
].map((name) => ({ name, type: "ss", server: "example.invalid", port: 443 }));

const urChain = { name: "UR-家宽-链式", type: "http", server: "x.invalid", port: 1, tls: true, "dialer-proxy": "住宅入口" };
const urDirect = { name: "UR-家宽-直连", type: "http", server: "x.invalid", port: 1, tls: true };
// Replace any UR fixture before feeding two controlled samples; never duplicate UR names.
const inputs = [...real.filter((p) => !String(p.name).startsWith("UR-")), urChain, urDirect];

const code = fs.readFileSync("mainline.js", "utf8");
function render(args) {
    const ctx = { console, $arguments: args };
    vm.createContext(ctx);
    vm.runInContext(code, ctx);
    return ctx.main({ proxies: inputs, "proxy-groups": [], rules: [] });
}

const AUTO_GROUPS = ["AI故障转移", "Google故障转移", "tagss浏览", "故障转移", "自动选择", "Telegram",
    "下载专用", "低倍率节点", "bkup", "手动选择", "Final"];
let failed = 0;
function assert(cond, msg) { if (!cond) { failed++; console.log("  FAIL:", msg); } else console.log("  ok:  ", msg); }

for (const args of [{}, { process: "true" }, { process: "true", browse: "tagss" }, { process: "false", telegram: "manual", browse: "tagss" }]) {
    console.log(`\n=== args=${JSON.stringify(args)} | public fixture nodes=${real.length} ===`);
    const out = render(args);
    const groups = out["proxy-groups"];
    const byName = Object.fromEntries(groups.map((g) => [g.name, g]));
    const urNames = ["UR-家宽-链式", "UR-家宽-直连"];
    const isUr = (n) => String(n).startsWith("UR-");

    assert(out.proxies.filter((p) => isUr(p.name)).length === 2, "both UR- nodes kept in output proxies");
    assert(byName["住宅代理"] && byName["住宅代理"].type === "select", "`住宅代理` exists and is select");
    assert(byName["住宅代理"] && !byName["住宅代理"].url, "`住宅代理` has no health check (no url)");
    assert(byName["住宅代理"] && urNames.every((n) => byName["住宅代理"].proxies.includes(n)), "`住宅代理` lists both UR- nodes");
    assert(byName["住宅入口"] && byName["住宅入口"].type === "select", "`住宅入口` exists and is select");
    const entry = (byName["住宅入口"] || {}).proxies || [];
    assert(entry.length > 0 && entry.every((n) => /^LXY-.*美国/u.test(n)), `\`住宅入口\` = LXY US nodes only (${entry.length}): ${entry.slice(0, 3).join(" | ")}`);
    assert(!entry.some(isUr), "`住宅入口` does not contain a UR- node (no self-loop)");
    const sel = byName["选择代理"].proxies || [];
    assert(sel.includes("住宅代理"), "`选择代理` has the `住宅代理` entry");
    // An outage profile has no TAG source at all; browse opt-in cannot create a missing pool.
    const hasTagssInput = real.some((p) => p.name.startsWith("TAG-"));
    assert(sel[0] === (args.browse === "tagss" && hasTagssInput ? "tagss浏览" : "故障转移"), `\`选择代理\` first entry unchanged (${sel[0]})`);
    assert(!sel.some(isUr), "`选择代理` lists the GROUP, never a bare UR- node");

    // THE invariant: no automatic / default pool contains a UR- node or the 住宅 groups
    for (const g of AUTO_GROUPS) {
        if (!byName[g]) continue;
        const members = byName[g].proxies || [];
        assert(!members.some(isUr), `${g}: no UR- node`);
        assert(!members.includes("住宅代理") && !members.includes("住宅入口"), `${g}: no 住宅 group reference`);
    }
    // every select group that reuses the shared default lists must not have picked up UR either
    for (const g of groups) {
        if (["住宅代理", "GLOBAL"].includes(g.name)) continue;
        const m = g.proxies || [];
        if (m.some(isUr)) assert(false, `${g.name} unexpectedly contains a UR- node`);
    }
    // dialer-proxy preserved on the node (written by SubStore, not by the override)
    const chainOut = out.proxies.find((p) => p.name === "UR-家宽-链式");
    assert(chainOut && chainOut["dialer-proxy"] === "住宅入口", "dialer-proxy preserved on chained node and resolves to the group name");
    assert(byName["住宅入口"], "dialer-proxy target group exists (else mihomo refuses the config)");
    // tripwire: nothing else moved
    assert(sel.includes("tagss专线") === (real.some((p) => p.name.startsWith("TAG-"))), "tagss专线 entry presence unchanged");
    const tg = byName["Telegram"];
    assert(tg && !/^选择代理$|^bkup$/.test(tg.proxies[0]), "Telegram guard: first member is still a concrete node");
}

// Compare unaffected groups and all non-membership attributes against the baseline.
// Only the authorized account pools and TAG browse/manual members may differ.
const code0 = require("node:child_process").execSync("git show HEAD:mainline.js", { cwd: process.cwd(), maxBuffer: 1 << 28 }).toString();
function renderWith(src, nodes, args) { const c = { console, $arguments: args }; vm.createContext(c); vm.runInContext(src, c); return c.main({ proxies: nodes, "proxy-groups": [], rules: [] }); }
const changedMembership = new Set(["AI服务", "谷歌服务", "AI故障转移", "Google故障转移", "tagss浏览", "tagss专线", "tagss高倍率"]);
for (const args of [{}, { process: "true", browse: "tagss" }]) {
    const a = renderWith(code, real, args), b = renderWith(code0, real, args);
    const normalize = (definitions) => definitions.map(g => changedMembership.has(g.name) ? { ...g, proxies: [] } : g);
    assert(JSON.stringify(normalize(a["proxy-groups"])) === JSON.stringify(normalize(b["proxy-groups"])), `no-UR input: unaffected groups and attributes unchanged args=${JSON.stringify(args)}`);
    assert(JSON.stringify(a.rules) === JSON.stringify(b.rules), "routing rules unchanged");
    assert(JSON.stringify(a.dns) === JSON.stringify(b.dns), "DNS unchanged");
    const withoutUr = a["proxy-groups"].map(g => ({...g, proxies: g.proxies.filter(n => !["住宅代理", "住宅入口"].includes(n))}));
    const withUr = renderWith(code, [...real, urChain, urDirect], args)["proxy-groups"]
        .filter(g => !["住宅代理", "住宅入口"].includes(g.name))
        .map(g => ({...g, proxies: g.proxies.filter(n => !["住宅代理", "住宅入口"].includes(n))}));
    assert(JSON.stringify(withUr) === JSON.stringify(withoutUr), "UR opt-in does not alter ordinary or automatic members");
}
console.log(failed ? `\n${failed} ASSERTION(S) FAILED` : "\nALL ASSERTIONS PASSED");
process.exit(failed ? 1 : 0);
