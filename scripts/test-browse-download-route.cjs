const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

// 浏览缺省走 tagss + 批量下载钉 LXY 的契约（2026-12-04）。
// 合成节点名只用于测契约；真实节点渲染见发布验收脚本。

const LXY_SG = "LXY-🇸🇬新加坡专线01|BGP|流媒体";
const LXY_LOW = "LXY-🇺🇸美国洛杉矶02|流媒体|0.01x";
const LXY_DEAD = "LXY-🇺🇸美国高速01|CTCU|0.1x"; // 已登记不可达
const TAG_SG = "TAG-🇸🇬 新加坡 03丨1x SG";
const TAG_US = "TAG-🇺🇸 美国-洛杉矶 04丨1x US";
const TAG_TOR = "TAG-🇯🇵 日本 02丨1x JP";
const TAG_DE = "TAG-🇩🇪 德国丨1x DE";

const mk = (name) => ({ name, type: "ss", server: "203.0.113.10", port: 443 });

function render(file, proxies, args = {}) {
    const context = { $arguments: args };
    vm.createContext(context);
    vm.runInContext(fs.readFileSync(file, "utf8"), context);
    return context.main({ proxies });
}

const group = (config, name) => {
    const found = config["proxy-groups"].find((g) => g.name === name);
    assert.ok(found, `缺少组 ${name}`);
    return found;
};

const DOWNLOAD_RULES = [
    "DOMAIN,objects.githubusercontent.com,下载专用",
    "DOMAIN,release-assets.githubusercontent.com,下载专用",
    "DOMAIN,codeload.github.com,下载专用",
    "DOMAIN,cdn-lfs.huggingface.co,下载专用",
    "DOMAIN,cas-bridge.xethub.hf.co,下载专用",
    "DOMAIN,files.pythonhosted.org,下载专用",
    "DOMAIN,registry.ollama.ai,下载专用",
];

// 浏览缺省不再为个别域名开洞（2026-12-04）：cdk / Cloudflare 挑战域名按普通网页走
// MATCH → Final → 选择代理。这里只断言「产物里没有它们的显式规则」+ 兜底链完好；
// 「实际命中 MATCH」的运行时证据由发布验收在真实内核日志里取。
const NO_SPECIAL_RULES = ["cdk.linux.do", "challenges.cloudflare.com"];

function assertNoSpecialRules(config, label) {
    for (const host of NO_SPECIAL_RULES) {
        const hit = config.rules.find((r) => r.includes(host));
        assert.equal(hit, undefined, `${label}: 仍为 ${host} 生成显式规则 ${hit}`);
    }
}

function assertRuleTargetsExist(config) {
    const groups = new Set(config["proxy-groups"].map((g) => g.name));
    for (const rule of config.rules) {
        if (rule.startsWith("PROCESS-NAME,")) continue;
        const cleaned = rule.replace(/,no-resolve$/, "");
        const parts = cleaned.split(",");
        const target = parts[parts.length - 1];
        if (target === "DIRECT" || target === "REJECT" || target === "REJECT-DROP") continue;
        assert.ok(
            groups.has(target) || config.proxies.some((p) => p.name === target),
            `规则目标不存在: ${rule}`
        );
    }
    assert.ok(!config.rules.some((r) => r.includes("undefined")), "出现 undefined 规则");
}

for (const file of ["mainline.js", "mainline.min.js"]) {
    const nodes = [
        mk(LXY_SG),
        mk(LXY_LOW),
        mk(LXY_DEAD),
        mk(TAG_SG),
        mk(TAG_US),
        mk(TAG_TOR),
        mk(TAG_DE),
    ];

    // ── 默认（WSL/NAS/公开订阅）：浏览缺省不变，下载组照样存在 ───────────────────
    const base = render(file, nodes);
    assert.equal(group(base, "选择代理").proxies[0], "故障转移", `${file}: 默认浏览缺省被改了`);
    assert.ok(
        !base["proxy-groups"].some((g) => g.name === "tagss浏览"),
        `${file}: 默认参数生成了 tagss浏览`
    );
    assertNoSpecialRules(base, `${file}: 默认参数`);
    const download = group(base, "下载专用");
    assert.equal(download.type, "fallback", `${file}: 下载专用 必须是 fallback`);
    assert.ok(
        download.proxies.length > 0 && download.proxies.length <= 12,
        `${file}: 下载专用 成员数异常`
    );
    assert.ok(
        download.proxies.every((n) => n.startsWith("LXY-")),
        `${file}: 下载专用 混入非 LXY 节点`
    );
    assert.ok(!download.proxies.includes(LXY_DEAD), `${file}: 下载专用 含不可达节点`);
    assert.equal(download.proxies[0], LXY_LOW, `${file}: 下载专用 低倍率节点未置顶`);
    for (const rule of DOWNLOAD_RULES) {
        const at = base.rules.indexOf(rule);
        assert.ok(at >= 0, `${file}: 缺少下载规则 ${rule}`);
        assert.ok(
            at > base.rules.indexOf("RULE-SET,zer0direct,DIRECT"),
            `${file}: 下载规则早于 zer0direct`
        );
        assert.ok(
            at < base.rules.findIndex((r) => r.startsWith("GEOSITE,github,")),
            `${file}: 下载规则晚于 GEOSITE,github`
        );
        assert.ok(
            at < base.rules.findIndex((r) => r.startsWith("RULE-SET,StaticResources,")),
            `${file}: 下载规则晚于静态资源`
        );
        assert.ok(
            at < base.rules.findIndex((r) => r.startsWith("GEOIP,cn,")),
            `${file}: 下载规则晚于 GEOIP,cn`
        );
    }
    // 下载专用 不得成为浏览缺省或其它组的入口
    for (const name of [
        "选择代理",
        "Final",
        "静态资源",
        "Github",
        "Video",
        "故障转移",
        "自动选择",
    ]) {
        const g = base["proxy-groups"].find((x) => x.name === name);
        assert.ok(!(g.proxies || []).includes("下载专用"), `${file}: ${name} 引用了下载专用`);
    }
    assertRuleTargetsExist(base);

    // ── browse=tagss（手机 / Windows 产物）：浏览缺省 = tagss浏览 ────────────────
    const browse = render(file, nodes, { browse: "tagss", process: "true" });
    const select = group(browse, "选择代理");
    assert.equal(select.proxies[0], "tagss浏览", `${file}: 浏览缺省不是 tagss浏览`);
    assert.ok(select.proxies.includes("故障转移"), `${file}: 选择代理 丢了故障转移`);
    assert.ok(select.proxies.includes("tagss专线"), `${file}: 购物手选 tagss专线 被删`);
    const tagssBrowse = group(browse, "tagss浏览");
    assert.equal(tagssBrowse.type, "fallback", `${file}: tagss浏览 必须是 fallback`);
    assert.ok(
        tagssBrowse.proxies.every((n) => n.startsWith("TAG-")),
        `${file}: tagss浏览 混入非 tagss`
    );
    assert.equal(tagssBrowse.proxies[0], TAG_SG, `${file}: tagss浏览 首位不是实测首选`);
    assert.ok(
        !tagssBrowse.proxies.includes(TAG_TOR) && !tagssBrowse.proxies.includes(TAG_DE),
        `${file}: tagss浏览 含排除节点`
    );
    assertNoSpecialRules(browse, `${file}: browse=tagss`);
    // cdk / 挑战域名按普通网页走：MATCH → Final → 选择代理 → tagss浏览
    assert.equal(browse.rules[browse.rules.length - 1], "MATCH,Final", `${file}: MATCH 不在末位`);
    assert.equal(
        browse.rules.filter((r) => r === "MATCH,Final").length,
        1,
        `${file}: MATCH,Final 重复`
    );
    assert.equal(group(browse, "Final").type, "select", `${file}: Final 不是 select`);
    assert.equal(group(browse, "Final").proxies[0], "选择代理", `${file}: Final 首选不是选择代理`);
    assert.equal(select.proxies[0], "tagss浏览", `${file}: 浏览缺省链没有落在 tagss浏览`);
    // AI/Google/Discord 不受影响：AI/Google 仍纯 tagss，Discord 仍 LXY 在前
    assert.equal(group(browse, "AI服务").proxies[0], "AI故障转移", `${file}: AI服务 入口变了`);
    assert.equal(
        group(browse, "谷歌服务").proxies[0],
        "Google故障转移",
        `${file}: 谷歌服务 入口变了`
    );
    assert.ok(
        group(browse, "Discord").proxies[0].startsWith("LXY-"),
        `${file}: Discord 首选不是 LXY`
    );
    // GEOIP,cn 直连仍在
    assert.ok(browse.rules.includes("GEOIP,cn,DIRECT"), `${file}: 国内直连兜底丢了`);
    assertRuleTargetsExist(browse);

    // ── browse=tagss 但订阅里没有 tagss → 退回原缺省，不留悬空引用 ───────────────
    const noTag = render(file, [mk(LXY_SG), mk(LXY_LOW)], { browse: "tagss" });
    assert.equal(
        group(noTag, "选择代理").proxies[0],
        "故障转移",
        `${file}: 无 tagss 时未退回原缺省`
    );
    assert.ok(
        !noTag["proxy-groups"].some((g) => g.name === "tagss浏览"),
        `${file}: 无 tagss 仍生成 tagss浏览`
    );
    assertNoSpecialRules(noTag, `${file}: 无 tagss`);
    assert.ok(group(noTag, "下载专用").proxies.length > 0, `${file}: 无 tagss 时下载专用丢了`);
    assertRuleTargetsExist(noTag);

    // ── 订阅里只有 tagss（无 LXY）→ 不生成下载组/规则，也不引用缺失组 ─────────────
    const tagOnly = render(file, [mk(TAG_SG), mk(TAG_US)], { browse: "tagss" });
    assert.ok(
        !tagOnly["proxy-groups"].some((g) => g.name === "下载专用"),
        `${file}: 无 LXY 仍生成下载专用`
    );
    for (const rule of DOWNLOAD_RULES) {
        assert.ok(!tagOnly.rules.includes(rule), `${file}: 无 LXY 仍生成 ${rule}`);
    }
    assertRuleTargetsExist(tagOnly);
}

console.log(
    "PASS: browse=tagss → 选择代理首位 tagss浏览（fallback、纯 tagss、排除节点不进池、购物手选保留）；" +
        "cdk/challenges 无显式规则、按 MATCH→Final→选择代理→tagss浏览 兜底；" +
        "下载专用 = 纯 LXY fallback 且规则前置于 GEOSITE,github/静态资源/GEOIP；" +
        "默认参数与无 tagss 场景保持原缺省；GEOIP,cn 直连仍在；无悬空组引用"
);
