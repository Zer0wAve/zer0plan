// Offline proof on REAL node names (synthetic names can't catch regex leakage).
// Feeds the production node list + two fake UR- nodes through the built override and asserts,
// group by group, exactly where UR- nodes are allowed to appear.
const fs = require("node:fs");
const vm = require("node:vm");
const yaml = require("yaml");

const prod = yaml.parse(fs.readFileSync(process.env.HOME + "/workspace/mihomo/config.yaml", "utf8"));
const real = prod.proxies.map((p) => ({ ...p }));
// strip credentials from the copies we feed (the script only reads names/types)
for (const p of real) for (const k of Object.keys(p)) if (/password|uuid|auth|psk|key|token/i.test(k)) p[k] = "x";

const urChain = { name: "UR-家宽-链式", type: "http", server: "x.invalid", port: 1, tls: true, "dialer-proxy": "住宅入口" };
const urDirect = { name: "UR-家宽-直连", type: "http", server: "x.invalid", port: 1, tls: true };
// 生产 mihomo 配置本身已含 UR- 节点；先剔掉再喂这两条受控样本，
// 否则断言「输出里恰好 2 条 UR-」会因为重复样本恒假（2026-12-09 实测 4 条）。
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
    console.log(`\n=== args=${JSON.stringify(args)} | real nodes=${real.length} ===`);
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

// Negative: without UR nodes, only the personal display order may differ, plus the
// explicit `tagss专线` choice inside 谷歌服务 / AI服务 (browse=tagss products only).
const code0 = require("node:child_process").execSync("git show HEAD:mainline.js", { cwd: process.cwd(), maxBuffer: 1 << 28 }).toString();
function renderWith(src, nodes, args) { const c = { console, $arguments: args }; vm.createContext(c); vm.runInContext(src, c); return c.main({ proxies: nodes, "proxy-groups": [], rules: [] }); }
for (const args of [{}, { process: "true", browse: "tagss" }]) {
    const a = renderWith(code, real, args), b = renderWith(code0, real, args);
    const render = (definitions) => definitions.map(x => ({ ...x, proxies: x.proxies.filter(n => n !== 'tagss浏览' && !(args.browse && n === 'tagss专线' && ['谷歌服务', 'AI服务'].includes(x.name))) })).filter(x => x.name !== 'tagss浏览');
    const normalize = (g) => args.browse ? render(g).sort((x, y) => x.name.localeCompare(y.name)).map(x => x.name === "GLOBAL" ? { ...x, proxies: [...x.proxies].sort() } : x) : g;
    const ga = normalize(a["proxy-groups"]), gb = normalize(b["proxy-groups"]);
    assert(JSON.stringify(ga) === JSON.stringify(gb), `no-UR input: group membership unchanged args=${JSON.stringify(args)}`);
}
console.log(failed ? `\n${failed} ASSERTION(S) FAILED` : "\nALL ASSERTIONS PASSED");
process.exit(failed ? 1 : 0);
