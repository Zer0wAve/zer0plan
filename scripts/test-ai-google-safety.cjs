const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

// AI/Google prefer TAG, then explicitly approved non-TAG backups only.
// This fixture has no approved LXY; arbitrary LXY / country groups / DIRECT remain forbidden.
// 本测试只用合成节点名做输入，不含任何真实订阅凭据。

const BAD_LXY = "LXY-🇺🇸美国01|流媒体|0.1x"; // 已登记送中
const SAFE_LXY_US = "LXY-🇺🇸美国03|流媒体|0.1x"; // 登记风险节点，不进 AI/Google
const SAFE_LXY_SG = "LXY-🇸🇬新加坡高速01|BGP|CTCUCM";
const TAG_SG = "TAG-🇸🇬 新加坡 03丨1x SG"; // 实测首选
const TAG_US = "TAG-🇺🇸 美国-洛杉矶 04丨1x US";
const TAG_JP_TOR = "TAG-🇯🇵 日本 02丨1x JP"; // 实测排除：Tor 出口段
const TAG_DE = "TAG-🇩🇪 德国丨1x DE"; // 实测排除：notebooklm unsupported
const TAG_NICHE = "TAG-🇰🇷 韩国家宽 01丨5x KR"; // 未测小众地区（不在 MEASURED_ORDER）
const TAG_HK = "TAG-🇭🇰 香港 01丨1x HK";

function mk(name, extra = {}) {
    return { name, type: "ss", server: "203.0.113.10", port: 443, ...extra };
}

function render(file, proxies, args = {}) {
    const context = { $arguments: args };
    vm.createContext(context);
    vm.runInContext(fs.readFileSync(file, "utf8"), context);
    return context.main({ proxies });
}

function reachableLeaves(config, startGroup) {
    const groups = new Map(config["proxy-groups"].map((g) => [g.name, g]));
    const nodeNames = new Set(config.proxies.map((p) => p.name));
    const leaves = new Set();
    const seenGroups = new Set();
    const stack = [startGroup];
    while (stack.length) {
        const name = stack.pop();
        const group = groups.get(name);
        if (group) {
            if (seenGroups.has(name)) continue;
            seenGroups.add(name);
            for (const member of group.proxies || []) {
                if (group["include-all"] && !(group.proxies || []).length) {
                    throw new Error(`${name}: include-all 且无显式成员，无法静态判定`);
                }
                stack.push(member);
            }
            continue;
        }
        if (name === "DIRECT" || name === "REJECT" || name === "REJECT-DROP") {
            leaves.add(name);
            continue;
        }
        if (!nodeNames.has(name)) throw new Error(`成员既不是组也不是节点: ${name}`);
        leaves.add(name);
    }
    return leaves;
}

function group(config, name) {
    const g = config["proxy-groups"].find((x) => x.name === name);
    assert.ok(g, `缺少组 ${name}`);
    return g;
}

const files = ["mainline.js", "mainline.min.js"];

for (const file of files) {
    // ── 场景 1：tagss 与 LXY 并存 → AI/Google 纯 tagss，LXY 一律不可达 ─────────────
    const config = render(file, [
        mk(BAD_LXY),
        mk(SAFE_LXY_US),
        mk(SAFE_LXY_SG),
        mk(TAG_SG),
        mk(TAG_US),
        mk(TAG_JP_TOR),
        mk(TAG_DE),
        mk(TAG_NICHE),
        mk(TAG_HK),
    ]);

    for (const entry of ["AI服务", "谷歌服务"]) {
        const leaves = reachableLeaves(config, entry);
        for (const lxy of [BAD_LXY, SAFE_LXY_US, SAFE_LXY_SG]) {
            assert.ok(
                !leaves.has(lxy),
                `${file}: ${entry} 仍可达 LXY 节点 ${lxy}（方案 A 要求纯 tagss）`
            );
        }
        for (const bad of [TAG_JP_TOR, TAG_DE]) {
            assert.ok(!leaves.has(bad), `${file}: ${entry} 可达实测排除的 tagss 节点 ${bad}`);
        }
        assert.ok(!leaves.has("DIRECT"), `${file}: ${entry} 可达 DIRECT`);
        assert.ok(leaves.has(TAG_SG) && leaves.has(TAG_US), `${file}: ${entry} 缺少 tagss 候选`);
        assert.ok(
            !leaves.has("美国节点") && !leaves.has("新加坡节点"),
            `${file}: ${entry} 嵌套了地区组`
        );
    }

    // 手选候选只列 tagss 具体节点，不引用任何组（除 AI故障转移；browse 产物另有 tagss专线 入口）
    const aiService = group(config, "AI服务");
    const groupNames = new Set(config["proxy-groups"].map((g) => g.name));
    assert.equal(aiService.proxies[0], "AI故障转移", `${file}: AI服务 默认入口变了`);
    assert.equal(aiService.proxies.includes("tagss专线"), false, `${file}: 非 browse 产物不该有 tagss专线 入口`);
    for (const member of aiService.proxies) {
        if (groupNames.has(member)) {
            assert.equal(member, "AI故障转移", `${file}: AI服务 手选候选引用了组 ${member}`);
        } else {
            assert.ok(
                member.startsWith("TAG-"),
                `${file}: AI服务 手选候选含非 tagss 节点 ${member}`
            );
        }
    }
    assert.equal(
        group(config, "谷歌服务").proxies[0],
        "Google故障转移",
        `${file}: 谷歌服务 默认入口变了`
    );
    for (const member of group(config, "谷歌服务").proxies) {
        if (!groupNames.has(member)) {
            assert.ok(
                member.startsWith("TAG-"),
                `${file}: 谷歌服务 手选候选含非 tagss 节点 ${member}`
            );
        }
    }

    // fallback 顺序 = 实测名次：新加坡 03 置顶，美国洛杉矶 04 次之
    const aifb = group(config, "AI故障转移").proxies;
    assert.equal(aifb[0], TAG_SG, `${file}: AI故障转移 首位不是实测首选`);
    assert.equal(aifb[1], TAG_US, `${file}: AI故障转移 第二位不是美国首选`);
    assert.ok(!aifb.includes(TAG_JP_TOR) && !aifb.includes(TAG_DE), `${file}: 故障转移含排除节点`);
    assert.deepEqual(
        [...group(config, "Google故障转移").proxies],
        [...aifb],
        `${file}: Google/AI 池不一致`
    );
    const rated = render(file, [mk(TAG_HK), mk(TAG_SG), mk(TAG_NICHE)], { browse: "tagss" });
    for (const name of ["AI服务", "谷歌服务", "tagss浏览"]) {
        assert.ok(!reachableLeaves(rated, name).has(TAG_NICHE), `${file}: ${name} 可达高倍率`);
    }
    const high = group(rated, "tagss高倍率");
    assert.equal(high.type, "select");
    assert.equal(high.url, undefined);
    assert.deepEqual([...high.proxies], [TAG_NICHE, "故障转移"]);
    assert.ok(!group(rated, "tagss专线").proxies.includes(TAG_NICHE));
    assert.ok(group(rated, "选择代理").proxies.includes("tagss高倍率"));
    const onlyHigh = render(file, [mk(TAG_NICHE)], { browse: "tagss" });
    assert.deepEqual([...group(onlyHigh, "AI故障转移").proxies], ["REJECT"]);
    assert.ok(!onlyHigh["proxy-groups"].some((g) => ["tagss浏览", "tagss专线"].includes(g.name)));

    // ── 普通用途保留：LXY 仍在 proxies 与普通组；tagss 不进任何普通自动组 ──────────
    for (const n of [BAD_LXY, SAFE_LXY_US, TAG_SG, TAG_NICHE, TAG_JP_TOR]) {
        assert.ok(
            config.proxies.some((p) => p.name === n),
            `${file}: 节点 ${n} 被删了`
        );
    }
    for (const entry of ["选择代理", "手动选择", "故障转移", "GLOBAL"]) {
        assert.ok(
            reachableLeaves(config, entry).has(BAD_LXY),
            `${file}: ${entry} 不再可达 LXY 节点`
        );
    }
    // 地区组 / 故障转移 / 自动选择 / Telegram / Video 不得混入 tagss
    const tagssLeakCheck = [
        "香港节点",
        "新加坡节点",
        "美国节点",
        "故障转移",
        "自动选择",
        "Telegram",
        "Video",
        "低倍率节点",
        "bkup",
    ];
    for (const g of tagssLeakCheck) {
        const grp = config["proxy-groups"].find((x) => x.name === g);
        if (!grp) continue;
        for (const member of grp.proxies || []) {
            assert.ok(
                !String(member).startsWith("TAG-"),
                `${file}: ${g} 混入了 tagss 节点 ${member}`
            );
        }
    }
    // tagss专线 手选组：列全部 tagss（含小众地区与排除节点），select 类型，无健康检查
    const tagssSel = group(config, "tagss专线");
    assert.equal(tagssSel.type, "select", `${file}: tagss专线 必须是 select`);
    assert.ok(tagssSel.url === undefined, `${file}: tagss专线 不应有健康检查 url`);
    for (const n of [TAG_SG, TAG_US, TAG_HK, TAG_JP_TOR, TAG_DE]) {
        assert.ok(tagssSel.proxies.includes(n), `${file}: tagss专线 缺少 ${n}`);
    }
    assert.ok(
        tagssSel.proxies.every((n) => n.startsWith("TAG-") || n === "故障转移"),
        `${file}: tagss专线 只能追加故障转移逃生`
    );
    // 排除节点排在队尾（实测名次优先）
    assert.ok(
        tagssSel.proxies.indexOf(TAG_SG) < tagssSel.proxies.indexOf(TAG_JP_TOR),
        `${file}: tagss专线 排除节点应排在已测节点之后`
    );
    // 选择代理 挂了 tagss专线 入口
    assert.ok(
        group(config, "选择代理").proxies.includes("tagss专线"),
        `${file}: 选择代理 缺少 tagss专线 入口`
    );

    // ── browse=tagss 个人产物：AI服务 / 谷歌服务 多一个 `tagss专线` 手选入口 ──────────────
    // 用户偶尔切到小众地区时在这里选；默认入口仍是故障转移，成员不引入 LXY。
    {
        const b = render(file, [mk(TAG_HK), mk(TAG_SG), mk(TAG_NICHE)], { browse: "tagss" });
        assert.equal(group(b, "AI服务").proxies[0], "AI故障转移", `${file}: browse AI服务 默认入口变了`);
        assert.equal(group(b, "谷歌服务").proxies[0], "Google故障转移", `${file}: browse 谷歌服务 默认入口变了`);
        for (const name of ["AI服务", "谷歌服务"]) {
            const p = group(b, name).proxies;
            assert.ok(p.includes("tagss专线"), `${file}: browse ${name} 缺少 tagss专线 入口`);
            for (const member of p) {
                assert.ok(
                    member.startsWith("TAG-") || ["AI故障转移", "Google故障转移", "tagss专线", "住宅代理"].includes(member),
                    `${file}: browse ${name} 含非预期成员 ${member}`
                );
            }
        }
        // 无 tagss 节点时不引用（组本身也不生成）
        const noTag = render(file, [mk(BAD_LXY)], { browse: "tagss" });
        assert.ok(!noTag["proxy-groups"].some((g) => g.name === "tagss专线"));
        assert.ok(!group(noTag, "AI服务").proxies.includes("tagss专线"));
    }

    // ── 场景 2：无 tagss → fail closed ─────────────────────────────────────────
    const noTagss = render(file, [mk(BAD_LXY), mk(SAFE_LXY_US), mk("LXY-🇭🇰香港高速01|BGP|CMCU")]);
    assert.deepEqual(
        [...group(noTagss, "AI故障转移").proxies],
        ["REJECT"],
        `${file}: 无 tagss 未 fail closed`
    );
    assert.deepEqual([...group(noTagss, "AI服务").proxies], ["AI故障转移", "REJECT"]);
    assert.deepEqual([...group(noTagss, "谷歌服务").proxies], ["Google故障转移", "REJECT"]);
    assert.deepEqual([...group(noTagss, "Google故障转移").proxies], ["REJECT"]);
    for (const entry of ["AI服务", "谷歌服务"]) {
        const leaves = reachableLeaves(noTagss, entry);
        assert.ok(
            !leaves.has("DIRECT") && !leaves.has(BAD_LXY) && !leaves.has(SAFE_LXY_US),
            `${file}: ${entry} 无 tagss 时回落了`
        );
        assert.ok(!leaves.has("美国节点"), `${file}: ${entry} 无 tagss 时回落通用地区组`);
    }
    // 无 tagss 时不生成 tagss专线 组，也不在选择代理 里引用
    assert.ok(
        !noTagss["proxy-groups"].some((g) => g.name === "tagss专线"),
        `${file}: 无 tagss 却生成了 tagss专线`
    );
    assert.ok(
        !group(noTagss, "选择代理").proxies.includes("tagss专线"),
        `${file}: 无 tagss 却在选择代理引用了 tagss专线`
    );

    // ── 场景 3：只有排除节点（无可用 tagss）→ 仍 fail closed ──────────────────────
    const onlyBadTag = render(file, [mk(TAG_JP_TOR), mk(TAG_DE)]);
    assert.deepEqual(
        [...group(onlyBadTag, "AI故障转移").proxies],
        ["REJECT"],
        `${file}: 只有排除节点时未 fail closed`
    );
}

// 规则不变：AI/Google 域名仍前置于通用静态规则
{
    const config = render("mainline.min.js", [mk(TAG_SG)]);
    const staticAt = config.rules.findIndex((rule) => rule.startsWith("RULE-SET,StaticResources,"));
    for (const rule of [
        "DOMAIN,cdn.openai.com,AI服务",
        "DOMAIN,fonts.googleapis.com,谷歌服务",
        "DOMAIN-SUFFIX,googleusercontent.com,谷歌服务",
        "DOMAIN,aicode.googleapis.com,AI服务",
    ]) {
        const index = config.rules.indexOf(rule);
        assert.ok(index >= 0 && index < staticAt, `${rule} 未在通用静态规则前生效`);
    }
}

console.log(
    "PASS: AI/Google block unapproved LXY, preserve TAG order and exclusions, fail closed without approved candidates; " +
        "TAG remains isolated from ordinary pools; manual TAG groups retain regions and explicit escape"
);

// ── `global=false`：不生成 GLOBAL 兜底组（Stash 端用）；默认与 `global=true` 仍生成 ────────
// 背景：Stash 的 include-all 会把所有顶层节点吸进 GLOBAL，其 dialer-proxy 环路检测会把
// 「上游组 → 节点 → GLOBAL → 含该节点的组」判成环。GLOBAL 不被任何规则/组引用，去掉无损。
{
    const node = mk(TAG_SG);
    for (const file of files) {
        const off = render(file, [node], { global: "false" });
        assert.ok(
            !off["proxy-groups"].some((g) => g.name === "GLOBAL"),
            `${file}: global=false 仍生成了 GLOBAL`
        );
        assert.ok(
            !off["proxy-groups"].some((g) => (g.proxies || []).includes("GLOBAL")),
            `${file}: global=false 后仍有组引用 GLOBAL`
        );
        assert.ok(!off.rules.some((r) => r.endsWith(",GLOBAL")), `${file}: global=false 后规则仍引用 GLOBAL`);
        const on = render(file, [node], { global: "true" });
        assert.ok(on["proxy-groups"].some((g) => g.name === "GLOBAL"), `${file}: global=true 未生成 GLOBAL`);
        // 默认（不传）必须仍生成，且其它组/规则与 global=true 完全一致
        const dflt = render(file, [node]);
        assert.ok(dflt["proxy-groups"].some((g) => g.name === "GLOBAL"), `${file}: 默认未生成 GLOBAL`);
        assert.equal(JSON.stringify(dflt), JSON.stringify(on), `${file}: 默认产物与 global=true 不一致`);
        // 关掉 GLOBAL 后，除 GLOBAL 外其它组与规则不变
        const { ["proxy-groups"]: pgOn, ...restOn } = on;
        const { ["proxy-groups"]: pgOff, ...restOff } = off;
        assert.equal(JSON.stringify(pgOn.filter((g) => g.name !== "GLOBAL")), JSON.stringify(pgOff), `${file}: global=false 改动了其它组`);
        assert.equal(JSON.stringify(restOn), JSON.stringify(restOff), `${file}: global=false 改动了 rules/dns/其它顶层键`);
    }
}
console.log("PASS: global=false 只移除 GLOBAL 兜底组，其余组/规则/顶层键不变；默认仍生成");
