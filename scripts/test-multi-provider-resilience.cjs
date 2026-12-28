const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

// Public, offline fixtures only; names encode policy, never subscription credentials.
const APPROVED = "LXY-🇯🇵日本高速02|BGP|CUCM";
const RISKY = "LXY-🇺🇸美国01|流媒体|0.1x";
const UNVERIFIED = "LXY-🇸🇬新加坡高速01|BGP|CTCUCM";
const TAG = "TAG-🇸🇬 新加坡 03丨1x SG";
const mk = (name) => ({ name, type: "ss", server: "example.invalid", port: 443 });
function render(file, names, args = {}, patch = () => {}) {
    const ctx = vm.createContext({ $arguments: args });
    vm.runInContext(fs.readFileSync(file, "utf8"), ctx);
    const proxies = names.map(mk);
    patch(proxies);
    return ctx.main({ proxies });
}
function groups(config) {
    return new Map(config["proxy-groups"].map((g) => [g.name, g]));
}
for (const file of ["mainline.js", "mainline.min.js"]) {
    for (const args of [{}, { browse: "tagss" }, { notagss: "true", browse: "tagss" }]) {
        const g = groups(render(file, [TAG, APPROVED, RISKY, UNVERIFIED, "UR-手选"], args));
        const safe = args.notagss ? [APPROVED] : [TAG, APPROVED];
        for (const [select, fallback] of [["AI服务", "AI故障转移"], ["谷歌服务", "Google故障转移"]]) {
            assert.deepEqual([...g.get(fallback).proxies], safe, `${file}: ${fallback} must append only approved concrete backup`);
            assert.deepEqual([...g.get(select).proxies].slice(0, safe.length + 1), [fallback, ...safe]);
            for (const bad of [RISKY, UNVERIFIED, "UR-手选", "DIRECT", "故障转移"]) {
                assert.ok(!g.get(fallback).proxies.includes(bad), `${fallback} unsafe auto member ${bad}`);
                assert.ok(!g.get(select).proxies.includes(bad), `${select} unsafe direct choice ${bad}`);
            }
        }
    }
    for (const names of [[RISKY, UNVERIFIED], []]) {
        const g = groups(render(file, names));
        for (const fallback of ["AI故障转移", "Google故障转移"]) {
            assert.deepEqual([...g.get(fallback).proxies], ["REJECT"], `${file}: no approved backup must fail closed`);
        }
    }
}
console.log("PASS: AI/Google append only approved backup; TAG absent uses approved backup or REJECT; risky/general LXY and UR stay out of automatic account pools");

for (const file of ["mainline.js", "mainline.min.js"]) {
    const g = groups(render(file, [TAG, APPROVED], {}, (nodes) => {
        nodes.find((n) => n.name === APPROVED)["dialer-proxy"] = TAG;
    }));
    assert.deepEqual([...g.get("AI故障转移").proxies], [TAG], "TAG-dependent LXY is not independent account backup");
}
console.log("PASS: TAG-dependent account backup excluded");
const JP_BACKUPS = [2, 3, 5].map((n) => `LXY-🇯🇵日本高速0${n}|BGP|CUCM`);
for (const file of ["mainline.js", "mainline.min.js"]) {
    const g = groups(render(file, [TAG, APPROVED, ...JP_BACKUPS, "LXY-🇸🇬新加坡高速05|BGP|CTCUCM", UNVERIFIED]));
    for (const name of ["AI故障转移", "Google故障转移"]) {
        assert.deepEqual([...g.get(name).proxies], [TAG, ...JP_BACKUPS], `${file}: freshly approved JP backups precede old SG`);
    }
    const noTag = groups(render(file, [...JP_BACKUPS, APPROVED], { notagss: "true" }));
    for (const name of ["AI故障转移", "Google故障转移"]) {
        assert.deepEqual([...noTag.get(name).proxies], [...JP_BACKUPS]);
    }
}
console.log("PASS: current multi-target-verified JP backups precede old SG; unapproved SG高速 nodes excluded");

function leaves(g, name, seen = new Set()) {
    if (!g.has(name)) return new Set([name]);
    assert.ok(!seen.has(name), `group cycle: ${name}`);
    const path = new Set([...seen, name]);
    return new Set((g.get(name).proxies || []).flatMap((member) => [...leaves(g, member, path)]));
}
const HIGH = "TAG-🇰🇷 韩国家宽 01丨5x KR";
const HK = "LXY-🇭🇰香港高速03|BGP|CMCU";
const FREE = "LDfree-bkup-美国";
for (const file of ["mainline.js", "mainline.min.js"]) {
    for (const args of [{}, { browse: "tagss" }, { browse: "tagss", grouptype: "1", regex: "true" }]) {
        const config = render(file, [TAG, HIGH, ...JP_BACKUPS, APPROVED, UNVERIFIED, RISKY, HK, FREE, "UR-手选", TAG, APPROVED], args);
        const g = groups(config);
        const concrete = new Set(config.proxies.map((node) => node.name));
        if (args.browse) {
            const browse = g.get("tagss浏览");
            const nonTagBrowse = browse.proxies.filter((n) => !n.startsWith("TAG-"));
            assert.ok(nonTagBrowse.length > 0 && nonTagBrowse.length <= 6, `${file}: browse backups must be bounded (1..6)`);
            assert.ok(nonTagBrowse.every((n) => g.get("故障转移").proxies.includes(n)), `${file}: browse backups must come from concrete ordinary fallback pool`);
            assert.ok(!browse.proxies.includes(UNVERIFIED), `${file}: browse backups should exclude degraded LXY when healthy backups exist`);
            assert.ok(!browse.proxies.includes(HK), "browse backups must retain ordinary fallback HK exclusion");
        }
        for (const name of ["tagss专线", "tagss高倍率"]) {
            const manual = g.get(name);
            assert.equal(manual.type, "select");
            assert.equal(manual.url, undefined);
            assert.equal(manual.proxies[0], name === "tagss专线" ? TAG : HIGH, "retain TAG default order");
            assert.equal(manual.proxies.at(-1), "故障转移", `${file}: ${name} needs explicit escape`);
        }
        for (const [name] of g) {
            const reachable = leaves(g, name);
            if ([...reachable].some((n) => n.startsWith("TAG-"))) {
                assert.ok([...reachable].some((n) => concrete.has(n) && !n.startsWith("TAG-") && !n.startsWith("UR-")), `${file}: ${name} depends only on TAG`);
            }
        }
        for (const name of ["AI故障转移", "Google故障转移", ...(args.browse ? ["tagss浏览"] : [])]) {
            const members = [...g.get(name).proxies];
            assert.equal(new Set(members).size, members.length, `${name}: duplicate members`);
            assert.ok(members.every((n) => concrete.has(n)), `${name}: nested/non-concrete member`);
            assert.ok(!members.some((n) => n.startsWith("UR-")), `${name}: UR must remain manual`);
        }
        for (const name of ["下载专用", "Video", "故障转移", "自动选择", "Telegram"]) {
            assert.ok(!g.get(name).proxies.some((n) => n.startsWith("TAG-")), `${name}: TAG isolation changed`);
        }
    }
    // Limitation, NOT a resilience success: TAG-only sources have no usable non-TAG leaf.
    const onlyTag = groups(render(file, [TAG, HIGH], { browse: "tagss" }));
    for (const name of ["AI故障转移", "Google故障转移", "tagss浏览", "tagss专线", "tagss高倍率"]) {
        assert.ok([...leaves(onlyTag, name)].every((n) => n.startsWith("TAG-") || n === "REJECT"));
    }
    assert.equal(onlyTag.get("tagss专线").proxies.at(-1), "故障转移");
    assert.equal(onlyTag.get("tagss高倍率").proxies.at(-1), "故障转移");
    assert.deepEqual([...onlyTag.get("tagss浏览").proxies], [TAG, "REJECT"]);
}
console.log("PASS: every TAG-bearing group has a concrete non-TAG reachable option when available; browse has concrete ordinary backups; manual TAG groups retain defaults and escape; download and UR isolation preserved");
