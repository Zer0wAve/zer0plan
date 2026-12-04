const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

// 浏览缺省走 tagss + 批量下载钉 LXY 的契约（2026-12-04）。
// 合成节点名只用于测契约；真实节点渲染见发布验收脚本。

const LXY_SG = "LXY-🇸🇬新加坡专线01|BGP|流媒体";
const LXY_LOW = "LXY-🇺🇸美国洛杉矶02|流媒体|0.01x";
const LXY_DEAD = "LXY-🇺🇸美国高速01|CTCU|0.1x"; // 已登记不可达
const TAG_HK01 = "TAG-🇭🇰 香港 01丨1x HK"; // 独立浏览池实测首选（Wikipedia 339ms 13/13）
const TAG_SG = "TAG-🇸🇬 新加坡 03丨1x SG"; // 浏览池第二梯队，按实测原序
const TAG_SG02 = "TAG-🇸🇬 新加坡 02丨1x SG";
const TAG_SG01 = "TAG-🇸🇬 新加坡 01丨1x SG";
const TAG_US = "TAG-🇺🇸 美国-洛杉矶 04丨1x US"; // 欧美后排
const TAG_TOR = "TAG-🇯🇵 日本 02丨1x JP";
const TAG_DE = "TAG-🇩🇪 德国丨1x DE";
// 浏览组独立健康探针：小型公开 HTTPS 端点（68B / 200），非 Google / 非 Cloudflare 挑战目标。
const BROWSE_PROBE = "https://www.apple.com/library/test/success.html";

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
        mk(TAG_HK01),
        mk(TAG_SG),
        mk(TAG_SG02),
        mk(TAG_SG01),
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
    // 默认（非 opt-in）产物组序不得漂移：仍是旧顺序，浏览组不出现、不重排。
    assert.deepEqual(
        [...base["proxy-groups"].map((g) => g.name)],
        [
            "选择代理",
            "手动选择",
            "自动选择",
            "故障转移",
            "AI服务",
            "Telegram",
            "Discord",
            "静态资源",
            "谷歌服务",
            "微软服务",
            "哔哩哔哩",
            "Xbox",
            "Github",
            "Video",
            "下载专用",
            "低倍率节点",
            "tagss专线",
            "E-Hentai",
            "广告拦截",
            "Final",
            "AI故障转移",
            "Google故障转移",
            "LXY待复测",
            "GLOBAL",
        ],
        `${file}: 默认产物组序漂移`
    );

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
    // 独立浏览池：HK01 首位 → SG03/02/01 原序 → 欧美后排；日本/德国仍排除。
    assert.equal(tagssBrowse.proxies[0], TAG_HK01, `${file}: tagss浏览 首位不是香港 01`);
    assert.deepEqual(
        [...tagssBrowse.proxies.slice(0, 4)],
        [TAG_HK01, TAG_SG, TAG_SG02, TAG_SG01],
        `${file}: tagss浏览 前四名不是 HK01→SG03/02/01`
    );
    assert.ok(
        tagssBrowse.proxies.indexOf(TAG_US) > tagssBrowse.proxies.indexOf(TAG_SG01),
        `${file}: 欧美节点没有排在亚洲实测节点之后`
    );
    assert.ok(
        !tagssBrowse.proxies.includes(TAG_TOR) && !tagssBrowse.proxies.includes(TAG_DE),
        `${file}: tagss浏览 含排除节点`
    );
    // 浏览组探针必须是小型公开 HTTPS 端点，且不能是 Google / Cloudflare 挑战目标。
    assert.equal(tagssBrowse.url, BROWSE_PROBE, `${file}: tagss浏览 健康探针不是约定端点`);
    assert.equal(tagssBrowse["expected-status"], "200", `${file}: tagss浏览 探针期望状态不是 200`);
    assert.ok(
        !/google|cloudflare/i.test(tagssBrowse.url),
        `${file}: tagss浏览 探针不应指向 Google/Cloudflare`
    );
    // AI/Google/Discord 完全不受浏览池 HK01 影响：仍以实测首选 SG03 / LXY 开头。
    assert.equal(group(browse, "AI故障转移").proxies[0], TAG_SG, `${file}: AI 池被浏览池污染`);
    assert.equal(
        group(browse, "Google故障转移").proxies[0],
        TAG_SG,
        `${file}: Google 池被浏览池污染`
    );
    assert.notEqual(group(browse, "Discord").proxies[0], TAG_HK01, `${file}: Discord 被移入 HK01`);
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

    // ── 客户端功能排序（仅 browse=tagss）：日常 → 地区/手选 → 下载/影音 → AI/Google → 通讯/其它 ──
    const idx = (name) => browse["proxy-groups"].findIndex((g) => g.name === name);
    assert.equal(browse["proxy-groups"][0].name, "选择代理", `${file}: browse 首组不是选择代理`);
    assert.deepEqual(
        [...browse["proxy-groups"].slice(0, 4).map((g) => g.name)],
        ["选择代理", "tagss浏览", "故障转移", "自动选择"],
        `${file}: 日常组没有聚在顶部`
    );
    // 地区/手选 在影音下载之前
    assert.ok(idx("手动选择") < idx("Video"), `${file}: 手动选择 没在 Video 之前`);
    assert.ok(idx("低倍率节点") < idx("Video"), `${file}: 低倍率节点 没在 Video 之前`);
    assert.ok(idx("tagss专线") < idx("Video"), `${file}: tagss专线 没在 Video 之前`);
    // 下载/影音 在 AI/Google 之前
    assert.ok(idx("Video") < idx("AI服务"), `${file}: Video 没在 AI 之前`);
    assert.ok(idx("下载专用") < idx("AI服务"), `${file}: 下载专用 没在 AI 之前`);
    // AI/Google 在通讯之前
    assert.ok(idx("AI故障转移") < idx("Telegram"), `${file}: AI故障转移 没在 Telegram 之前`);
    assert.ok(
        idx("Google故障转移") < idx("Telegram"),
        `${file}: Google故障转移 没在 Telegram 之前`
    );
    // 通讯与其它用途相邻
    assert.ok(idx("Telegram") < idx("Discord"), `${file}: Telegram 没在 Discord 之前`);
    assert.ok(idx("Discord") < idx("微软服务"), `${file}: Discord 与其它用途不相邻`);
    // 不造分隔代理组：所有组名必须是已知组或地区组
    const knownGroups = new Set([
        "选择代理",
        "手动选择",
        "自动选择",
        "故障转移",
        "tagss浏览",
        "tagss专线",
        "AI服务",
        "AI故障转移",
        "谷歌服务",
        "Google故障转移",
        "Telegram",
        "Discord",
        "前置代理",
        "落地节点",
        "静态资源",
        "微软服务",
        "哔哩哔哩",
        "Xbox",
        "Github",
        "Video",
        "下载专用",
        "低倍率节点",
        "bkup",
        "E-Hentai",
        "广告拦截",
        "Final",
        "LXY待复测",
        "GLOBAL",
    ]);
    for (const g of browse["proxy-groups"]) {
        assert.ok(
            knownGroups.has(g.name) || g.name.endsWith("节点"),
            `${file}: 出现未知/分隔代理组 ${g.name}`
        );
    }
    // GLOBAL 是自定义列表，部分客户端可能按它排序；其子序必须与 YAML 组序一致，且保留首选 选择代理。
    const nonGlobalNames = browse["proxy-groups"]
        .filter((g) => g.name !== "GLOBAL")
        .map((g) => g.name);
    assert.deepEqual(
        [...group(browse, "GLOBAL").proxies],
        [...nonGlobalNames],
        `${file}: GLOBAL 子序列与 YAML 组序不一致`
    );
    assert.equal(group(browse, "GLOBAL").proxies[0], "选择代理", `${file}: GLOBAL 首选被改`);
    assert.equal(group(browse, "GLOBAL").proxies[1], "tagss浏览", `${file}: GLOBAL 中浏览组不可见`);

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
    // 无 tagss 时属于退化场景：不得重排，保持同节点集的默认组序。
    const noTagDefault = render(file, [mk(LXY_SG), mk(LXY_LOW)]);
    assert.deepEqual(
        [...noTag["proxy-groups"].map((g) => g.name)],
        [...noTagDefault["proxy-groups"].map((g) => g.name)],
        `${file}: 无 tagss 的 browse=tagss 产物被重排`
    );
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
