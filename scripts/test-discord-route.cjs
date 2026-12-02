
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

// Discord 单独路由回归（2026-12-02）：
// discord 必须落到独立的 Discord 组（fallback + 具体节点 + 打 Discord 自己的探针），
// 不能再被 StaticResources / GFWList 先接走、跟着 选择代理→故障转移 的 cp.cloudflare.com
// 竞速结果漂移。GEOSITE,discord 的规则位置是这一点的唯一保证，故在这里钉死。

const mk = (name, extra = {}) => ({ name, type: "ss", server: "203.0.113.9", port: 443, ...extra });

const PROXIES = [
    ...["新加坡", "日本", "香港", "美国", "英国"].flatMap((c) =>
        [1, 2].map((i) => mk(`LXY-🇨🇳${c}测试0${i}|BGP|CTCUCM`))
    ),
    mk("LXY-🇬🇧英国伦敦02|流媒体|0.1x"),
    mk("LXY-🇺🇸美国03|流媒体|0.1x"),
    mk("LXY-🇸🇬新加坡专线01|BGP|流媒体"),
];

function render(file) {
    const out = vm.runInNewContext(
        `(function(){${fs.readFileSync(file, "utf8")}\nreturn main;})()`
    )({ proxies: PROXIES });
    return out;
}

for (const file of ["mainline.js", "mainline.min.js"]) {
    const out = render(file);
    const groups = new Map(out["proxy-groups"].map((g) => [g.name, g]));
    const dg = groups.get("Discord");
    assert.ok(dg, `${file}: 缺少 Discord 组`);
    assert.equal(dg.type, "fallback", `${file}: Discord 组必须是 fallback（换节点会断 WS）`);
    assert.equal(dg.url, "https://discord.com/api/v10/gateway", `${file}: Discord 探针打错目标`);
    assert.equal(String(dg["expected-status"]), "200", `${file}: Discord 探针期望状态必须是 200`);
    assert.ok(dg.interval >= 60, `${file}: Discord 探测间隔过密（预算 = 成员数 × interval）`);
    assert.ok(dg.proxies.length > 0 && dg.proxies.length <= 20, `${file}: Discord 成员数越界`);
    for (const m of dg.proxies) {
        assert.ok(!groups.has(m), `${file}: Discord 组嵌了子组 ${m}（fallback 嵌组不会降级逃生）`);
    }
    // 实测第一名必须置顶：fallback 只取第一个健康节点，顺序就是体验。
    assert.equal(dg.proxies[0], "LXY-🇬🇧英国伦敦02|流媒体|0.1x", `${file}: Discord 首位不是实测最优`);

    // 规则位置：必须在 StaticResources / CDNResources / GFWList 之前，且指向 Discord 组。
    const rules = out.rules;
    const di = rules.indexOf("GEOSITE,discord,Discord");
    assert.ok(di >= 0, `${file}: 缺少 GEOSITE,discord 规则`);
    for (const earlier of ["StaticResources", "CDNResources", "AdditionalCDNResources", "GFWList"]) {
        const i = rules.findIndex((r) => r.includes(`,${earlier},`));
        assert.ok(i < 0 || di < i, `${file}: ${earlier} 抢在 discord 之前命中`);
    }
    assert.ok(!rules.some((r) => /discord/i.test(r) && r.includes("选择代理")), `${file}: discord 仍指向选择代理`);

    // Discord 组不能被塞进 选择代理 的默认链路（否则默认流量会跟着走）
    assert.ok(!groups.get("选择代理").proxies.includes("Discord"), `${file}: Discord 被塞进选择代理`);
}

console.log("PASS: Discord 独立 fallback 组（具体节点/自身探针/实测置顶），规则前置于 StaticResources 与 GFWList，未接入选择代理");
