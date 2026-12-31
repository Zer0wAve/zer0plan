import {
    CDN_URL,
    SPEEDTEST_URL,
    NODE_SUFFIX,
    PROXY_GROUPS,
    REJECT_TARGET,
    TAGSS_BROWSE_BACKUP_MAX,
    TAGSS_BROWSE_BACKUP_PREFERRED,
    TAGSS_BROWSE_EXCLUDED_NODES,
    TAGSS_BROWSE_MEASURED_ORDER,
    TAGSS_EXCLUDED_NODES,
    TAGSS_MEASURED_ORDER,
    countriesMeta,
} from "./constants";

import type { BuildProxyGroupsInput, GroupType, ProxyGroup, ProxyNode } from "./types";
import { isNotNull } from "./utils";
import { lxyRank } from "./lxy_health";
import {
    AI_GOOGLE_PREFERRED_NODE_NAMES,
    isAiGoogleExcludedNode,
    isUnreachableNode,
} from "./node_policy";

interface BuildGroupByTypeInput {
    name: string;
    icon: string;
    groupType: GroupType;
    nodeSource: Pick<ProxyGroup, "proxies" | "include-all" | "filter" | "exclude-filter">;
}

function buildGroupByType({
    name,
    icon,
    groupType,
    nodeSource,
}: BuildGroupByTypeInput): ProxyGroup {
    switch (groupType) {
        case 0:
            return { name, icon, type: "select", ...nodeSource };
        case 1:
            return {
                name,
                icon,
                type: "url-test",
                url: SPEEDTEST_URL,
                interval: 60,
                tolerance: 20,
                lazy: true,
                ...nodeSource,
            };
        case 2:
            return {
                name,
                icon,
                type: "load-balance",
                strategy: "sticky-sessions",
                url: SPEEDTEST_URL,
                interval: 60,
                tolerance: 20,
                lazy: true,
                ...nodeSource,
            };
    }
}

const TAGSS_EXCLUDED_SET = new Set(TAGSS_EXCLUDED_NODES.map((name) => name.trim()));

/** tagss 节点内：实测排除（Tor 出口段 / 地区不受支持 / 实验节点）。 */
function isTagssExcluded(name: string): boolean {
    return TAGSS_EXCLUDED_SET.has(name.trim());
}

/**
 * 构造 tagss 有序候选：按给定实测名次排序，未列出的新节点追加在队尾；
 * 排除名单内的节点不进任何池。
 */
function orderTagssByMeasured(tagssNodes: ProxyNode[], order: readonly string[]): string[] {
    const rank = new Map(order.map((name, i) => [name, i]));
    return [...tagssNodes]
        .map((node) => node.name)
        .filter(isNotNull)
        .filter((name) => !isTagssExcluded(name))
        .filter((name, idx, arr) => arr.indexOf(name) === idx)
        .sort((a, b) => {
            const ia = rank.get(a) ?? Number.MAX_SAFE_INTEGER;
            const ib = rank.get(b) ?? Number.MAX_SAFE_INTEGER;
            return ia - ib;
        });
}

export function buildTagssOrdered(tagssNodes: ProxyNode[], maxMembers: number): string[] {
    const ordered = orderTagssByMeasured(tagssNodes, TAGSS_MEASURED_ORDER);
    return ordered.length ? ordered.slice(0, maxMembers) : [];
}

/** tagss 浏览池上限：与 AI/Google 池同量级（20 个 × 60s ≈ 20 次探测/分钟）。 */
export const TAGSS_MAX_MEMBERS = 20;

/** tagss 浏览池：实测名次排序，排除节点不进池；空数组表示这一端没有可用 tagss。 */
export function buildTagssPool(tagssNodes: ProxyNode[]): string[] {
    return buildTagssOrdered(tagssNodes, TAGSS_MAX_MEMBERS);
}

/**
 * tagss 浏览池：按浏览白名单与浏览排除名单筛选（不复用 AI/Google 的日本 Tor 排除）。
 * AI/Google 继续使用独立口径；Discord 随日常选择代理。
 */
export function buildTagssBrowsePool(tagssNodes: ProxyNode[]): string[] {
    const available = new Set(tagssNodes.map((n) => n.name));
    const excluded = new Set(TAGSS_BROWSE_EXCLUDED_NODES);
    return TAGSS_BROWSE_MEASURED_ORDER.filter((name) => available.has(name) && !excluded.has(name));
}

const TAGSS_BROWSE_BACKUP_RANK = new Map(
    TAGSS_BROWSE_BACKUP_PREFERRED.map((name, index) => [name, index])
);

/**
 * tagss浏览 组的非 TAG 逃生候选：从普通故障转移池（已去香港、隔离、TAG、UR）里
 * 精选至多 TAGSS_BROWSE_BACKUP_MAX 个较优节点；默认排除 degraded，仅全员降级时才兜底。
 */
export function buildTagssBrowseBackups(generalBackups: string[]): string[] {
    if (generalBackups.length === 0) return [];
    if (generalBackups.length === 1 && generalBackups[0] === REJECT_TARGET) {
        return [REJECT_TARGET];
    }
    const nonDegraded = generalBackups.filter((name) => lxyRank(name) < 2);
    const pool = nonDegraded.length > 0 ? nonDegraded : generalBackups;
    return [...pool]
        .sort(
            (a, b) =>
                lxyRank(a) - lxyRank(b) ||
                (TAGSS_BROWSE_BACKUP_RANK.get(a) ?? Number.MAX_SAFE_INTEGER) -
                    (TAGSS_BROWSE_BACKUP_RANK.get(b) ?? Number.MAX_SAFE_INTEGER)
        )
        .slice(0, TAGSS_BROWSE_BACKUP_MAX);
}

// YouTube / streaming outlets: prioritize healthy low-latency SG BGP, then JP BGP/streaming, then HK.
// Low-rate US/UK streaming nodes (0.01x/0.1x) stay in 下载专用 for bulk downloads, not at the front of Video.
const VIDEO_PREFERRED_ORDER: readonly string[] = [
    "LXY-🇸🇬新加坡高速03|BGP|CTCUCM",
    "LXY-🇸🇬新加坡高速05|BGP|CTCUCM",
    "LXY-🇸🇬新加坡高速04|BGP|CTCUCM",
    "LXY-🇸🇬新加坡高速02|BGP|CTCUCM",
    "LXY-🇯🇵日本高速05|BGP|CUCM",
    "LXY-🇯🇵日本高速03|BGP|CUCM",
    "LXY-🇯🇵日本高速02|BGP|CUCM",
    "LXY-🇯🇵日本高速01|BGP|CUCM",
    "LXY-🇯🇵日本专线04|BGP|流媒体",
    "LXY-🇭🇰香港高速03|BGP|CMCU",
    "LXY-🇭🇰香港高速04|BGP|CMCU",
    "LXY-🇭🇰香港高速05|BGP|CMCU",
];
const VIDEO_PREFERRED_RANK = new Map(VIDEO_PREFERRED_ORDER.map((name, index) => [name, index]));

/**
 * `Video` 组成员：只取 LXY 常规节点（新加坡 BGP 优先，其次日本/香港），**不含 tagss**。
 */
export function buildVideoMembers(nodes: ProxyNode[]): string[] {
    return nodes
        .filter((node) => !/bkup/i.test(node.name || ""))
        .map((node) => node.name)
        .filter(isNotNull)
        .filter((name) => name.startsWith("LXY-"))
        .sort(
            (a, b) =>
                lxyRank(a) - lxyRank(b) ||
                (VIDEO_PREFERRED_RANK.get(a) ?? Infinity) - (VIDEO_PREFERRED_RANK.get(b) ?? Infinity)
        )
        .slice(0, 12);
}

// Low-rate outlets that reached both YouTube and the download probe, followed by normal LXY.
const DOWNLOAD_BULK_RANK = new Map(
    [
        "LXY-🇺🇸美国洛杉矶02|流媒体|0.01x",
        "LXY-🇺🇸美国洛杉矶01|流媒体|0.01x",
        "LXY-🇬🇧英国伦敦02|流媒体|0.1x",
        "LXY-🇬🇧英国伦敦01|流媒体|0.1x",
        "LXY-🇺🇸美国04|流媒体|0.1x",
    ].map((name, index) => [name, index])
);

/**
 * `下载专用` 组成员：只取 LXY 常规节点（低倍率先行），**不含 tagss**。
 * 传 nonLandingNodes（bkup 已在此处再排一次，和 Video 的口径一致）。
 */
export function buildDownloadMembers(nodes: ProxyNode[]): string[] {
    return nodes
        .filter((node) => !/bkup/i.test(node.name || ""))
        .map((node) => node.name)
        .filter(isNotNull)
        .filter((name) => name.startsWith("LXY-"))
        .sort(
            (a, b) =>
                lxyRank(a) - lxyRank(b) ||
                (DOWNLOAD_BULK_RANK.get(a) ?? Infinity) - (DOWNLOAD_BULK_RANK.get(b) ?? Infinity)
        )
        .slice(0, 12);
}

/**
 * `browse=tagss` 产物的客户端功能排序：只重排组在 YAML / GLOBAL 里的展示顺序，
 * 排序不改组名、成员或规则；非 opt-in 产物不经过这里。
 * 聚类：日常 → Google/AI/住宅手选 → 地区/手选 → 下载/影音 → 服务备用与通讯。
 */
const PURPOSE_RANK: Record<string, number> = {
    [PROXY_GROUPS.SELECT]: 0,
    [PROXY_GROUPS.TAGSS_BROWSE]: 1,
    [PROXY_GROUPS.FALLBACK]: 2,
    [PROXY_GROUPS.AUTO]: 3,
    [PROXY_GROUPS.GOOGLE]: 4,
    [PROXY_GROUPS.AI_SERVICE]: 5,
    [PROXY_GROUPS.URNETWORK_SELECT]: 6,
    [PROXY_GROUPS.MANUAL]: 10,
    [PROXY_GROUPS.LOW_COST]: 12,
    [PROXY_GROUPS.BKUP]: 13,
    [PROXY_GROUPS.FRONT_PROXY]: 14,
    [PROXY_GROUPS.LANDING]: 15,
    [PROXY_GROUPS.TAGSS_SELECT]: 16,
    [PROXY_GROUPS.TAGSS_HIGH_RATE]: 17,
    [PROXY_GROUPS.URNETWORK_ENTRY]: 19,
    [PROXY_GROUPS.VIDEO]: 20,
    [PROXY_GROUPS.DOWNLOAD]: 21,
    [PROXY_GROUPS.AI_FALLBACK]: 32,
    [PROXY_GROUPS.GOOGLE_FALLBACK]: 33,
    [PROXY_GROUPS.TELEGRAM]: 40,
    [PROXY_GROUPS.MICROSOFT]: 42,
    [PROXY_GROUPS.GITHUB]: 43,
    [PROXY_GROUPS.BILIBILI]: 44,
    [PROXY_GROUPS.XBOX]: 45,
    [PROXY_GROUPS.STATIC_RESOURCES]: 46,
    [PROXY_GROUPS.EHENTAI]: 47,
    [PROXY_GROUPS.AD_BLOCK]: 48,
    [PROXY_GROUPS.FINAL]: 49,
};

/** 地区组（`<国家>节点`）统一排在 手动选择 之后、下载/影音之前。 */
const REGION_CLUSTER_RANK = 11;

function purposeRank(name: string): number {
    const explicit = PURPOSE_RANK[name];
    if (explicit !== undefined) return explicit;
    if (name.endsWith(NODE_SUFFIX)) return REGION_CLUSTER_RANK;
    return 50;
}

export function orderGroupsByPurpose(groups: ProxyGroup[]): ProxyGroup[] {
    return [...groups].sort((a, b) => purposeRank(a.name) - purposeRank(b.name));
}

export function buildProxyGroups({
    groupType,
    countryNames,
    countryNodes,
    lowCostNodes,
    bkupNodes,
    nonLandingNodes,
    landing,
    landingNodes,
    tagssNodes,
    tagssHighRateMembers,
    tagssOrdered,
    tagssBrowseOrdered,
    browseTagss,
    downloadMembers,
    urnetworkMembers,
    urnetworkEntryMembers,
    defaultProxies,
    defaultProxiesDirect,
    defaultSelector,
    frontProxySelector,
    telegramManual,
}: BuildProxyGroupsInput): ProxyGroup[] {
    const hasTW = countryNames.includes("台湾");
    const hasHK = countryNames.includes("香港");
    const hasBkup = bkupNodes.length > 0;

    // Account pools retain TAG preference, then only explicitly verified non-TAG backups.
    // Never broaden this to general LXY, country groups, residential or DIRECT.
    // A TAG-only input cannot provide provider resilience: no non-TAG node is invented,
    // and REJECT is fail-closed behavior, not a usable backup. Production needs approved LXY.
    // Account backups must be standalone outlets. An approved label chained to
    // an unverified/TAG dialer is not an independently verified backup.
    const availableNames = new Set(
        nonLandingNodes
            .filter((node) => !node["dialer-proxy"])
            .map((node) => node.name)
    );
    const approvedBackups = AI_GOOGLE_PREFERRED_NODE_NAMES.filter(
        (name) =>
            availableNames.has(name) &&
            !name.startsWith("TAG-") &&
            !isAiGoogleExcludedNode(name) &&
            !isUnreachableNode(name)
    );
    const accountPool = [...new Set([...tagssOrdered, ...approvedBackups])];
    const aiSafeMembers = accountPool.length ? accountPool : [REJECT_TARGET];
    const googleSafeProxies = aiSafeMembers;
    // Explicit opt-in for personal clients only; never put residential into a fallback pool.
    const serviceResidentialChoice =
        browseTagss && urnetworkMembers.length > 0 ? [PROXY_GROUPS.URNETWORK_SELECT] : [];

    // tagss专线 手选组：列全部 tagss 节点（含日本/韩国/港台/澳新/东南亚/欧洲等小众地区），
    // 用户偶尔要「切到指定地区购物」时在这里手选；按 tagss 实测名次排，未测地区按原名排。
    // 不进任何自动池（fallback/url-test），只能手动选，避免误耗 250G 专线流量。
    // 排除名单（Tor 段/德国 unsupported/实验节点）仍不列——这些对 Google 不可信，
    // 但购物等普通用途仍可用，所以这里**保留**它们（只是排在最后）。
    const tagssSelectMembers = (() => {
        const rank = new Map(TAGSS_MEASURED_ORDER.map((name, i) => [name, i]));
        const excludedRank = new Map(TAGSS_EXCLUDED_NODES.map((name, i) => [name, i]));
        return [...tagssNodes]
            .map((node) => node.name)
            .filter(isNotNull)
            .filter((name, idx, arr) => arr.indexOf(name) === idx)
            .sort((a, b) => {
                const ia = rank.get(a) ?? Number.MAX_SAFE_INTEGER;
                const ib = rank.get(b) ?? Number.MAX_SAFE_INTEGER;
                if (ia !== ib) return ia - ib;
                const ea = excludedRank.has(a) ? excludedRank.get(a)! : -1;
                const eb = excludedRank.has(b) ? excludedRank.get(b)! : -1;
                return ea - eb;
            });
    })();

    // AI服务 / 谷歌服务 的手选入口（用户 2026-12-19 要求）：在默认故障转移之外，
    // 直接挂 `tagss专线` 手选组，切小众地区时不用绕到「选择代理」改全局出口。
    // 仅 browse=tagss 的个人产物、且本端有 tagss 节点时才有；该组是 select、无健康检查，
    // 手选入口含普通故障转移逃生；它不是账号自动池的一部分。
    const tagssServiceChoice =
        browseTagss && tagssSelectMembers.length > 0 ? [PROXY_GROUPS.TAGSS_SELECT] : [];

    // Telegram 组 = fallback，成员是具体 LXY 节点；无 LXY 时不借用 TagSS。
    // 绝不把 SELECT/竞速组放在首位：select 组永远不会“健康检查失败”，会导致 fallback
    // 永远卡在竞速选出的坏节点上（曾实测卡大半天，Telegram 消息发不出）。
    // 2026-11-28：订阅主力从花云换成 LXY 后，HK 住宅 IP / HK 高速01·02 / JP CTCU 全线阵亡，
    // 新加坡（BGP 专线+高速）是唯一 6/6 全通的整片，故新加坡提到第一位。
    const telegramPreferredCountries = ["新加坡", "日本", "香港", "美国", "台湾"];

    // ── 实测优先顺序（2026-11-28 全池重测版）──────────────────────────────────
    // fallback 只取**第一个健康节点**，所以顺序就是体验：排在前面 = 一直在用。
    // 这份名单是拿 api.telegram.org/bot 逐节点实测出来的（每节点 6 轮，成功率优先、
    // 同为成功再比中位延迟），不是按名字猜的。刷新方法：
    //     python3 ~/.hermes/scripts/telegram_rank_members.py --rounds 6 --all-candidates
    // 把输出的 TELEGRAM_MEASURED_ORDER 整段替换到这里，然后 build → push →
    // purge jsDelivr → mihomo-update.sh（WSL 直接拉 desktop_noflw，不再用 /api/sync/artifacts）。
    // 名单里没有的节点不会丢：未列出的按下面的原优先级追加在后面（新节点/新线路
    // 先排在队尾，等下一轮重测再往上提）。全 6 轮失败的死点故意不列——
    // 它们排最后也只会占探测预算。
    const TELEGRAM_MEASURED_ORDER = [
        // 2026-11-28 全池实测（每节点 6 轮）：以下 20 个节点 6/6 全通，按中位延迟升序。
        // 上一版名单是花云/LXYbkup 时代的，切到 LXY 后命中 0/20，才会退化成按国家取前 20
        // 把 12 个死点（HK 住宅 IP、HK 高速01/02、JP CTCU）装进组里。
        "LXY-🇸🇬新加坡专线01|BGP|流媒体",
        "LXY-🇸🇬新加坡专线04|BGP|流媒体",
        "LXY-🇸🇬新加坡专线03|BGP|流媒体",
        "LXY-🇸🇬新加坡专线02|BGP|流媒体",
        "LXY-🇸🇬新加坡高速01|BGP|CTCUCM",
        "LXY-🇸🇬新加坡高速02|BGP|CTCUCM",
        "LXY-🇸🇬新加坡高速05|BGP|CTCUCM",
        "LXY-🇸🇬新加坡高速03|BGP|CTCUCM",
        "LXY-🇸🇬新加坡高速04|BGP|CTCUCM",
        "LXY-🇯🇵日本专线02|BGP|流媒体",
        "LXY-🇯🇵日本专线01|BGP|流媒体",
        "LXY-🇯🇵日本专线04|BGP|流媒体",
        "LXY-🇯🇵日本专线03|BGP|流媒体",
        "LXY-🇭🇰香港高速05|BGP|CMCU",
        "LXY-🇭🇰香港高速04|BGP|CMCU",
        "LXY-🇭🇰香港高速03|BGP|CMCU",
        "LXY-🇺🇸美国03|流媒体|0.1x",
        "LXY-🇯🇵日本高速04|BGP|CUCM",
        "LXY-🇯🇵日本高速02|BGP|CUCM",
        "LXY-🇯🇵日本高速01|BGP|CUCM",
    ];

    const isExperimental = (node: ProxyNode) => Boolean(node.name?.includes("实验性"));
    const isAdvanced = (node: ProxyNode) => Boolean(node.name?.includes("高级"));

    // 每个优先国家内的候选节点（实验性节点仅在手机手动模式下纳入）。
    const telegramCandidatesByCountry = telegramPreferredCountries.map((country) =>
        (countryNodes[country] || [])
            .filter(
                (node) => node.name?.startsWith("LXY-") && (telegramManual || !isExperimental(node))
            )
            .sort((a, b) => {
                // 国家内优先级：实验性(低倍率) > 高级 > 标准
                const rank = (node: ProxyNode) =>
                    isExperimental(node) ? 0 : isAdvanced(node) ? 1 : 2;
                return rank(a) - rank(b);
            })
    );

    // Telegram 组是 fallback：只取第一个健康节点，且无法手动切换。
    // 故低倍率(实验性)节点必须整体前置才真正生效，全不可用时自动回落到高级/标准。
    // 注意：实验性节点每个国家各一个，若只做「国家内前置」，排在首个国家之后的低倍率
    // 节点会被前面的付费节点挡住而永不启用 —— 因此把全部低倍率节点提到整体最前。
    const telegramLowCostFirst = telegramCandidatesByCountry
        .flatMap((nodes) => nodes.filter(isExperimental))
        .map((node) => node.name)
        .filter(isNotNull);
    const telegramRegular = telegramCandidatesByCountry
        .flatMap((nodes) => nodes.filter((node) => !isExperimental(node)))
        .map((node) => node.name)
        .filter(isNotNull);

    // 候选池 = LXY 优先地区 + 其他地区 LXY，去重。
    // bkup 必须作为**具体节点**直接排进来：末尾塞「故障转移」组不会降级逃生
    // （fallback 里嵌组，子组只剩死节点时父组仍停在子组上，2026-10-30 实测确认）。
    const telegramPool = [
        ...telegramLowCostFirst,
        ...telegramRegular,
        ...nonLandingNodes
            .filter((node) => node.name?.startsWith("LXY-") && !isExperimental(node))
            .map((node) => node.name)
            .filter(isNotNull),
    ].filter((name, idx, arr) => arr.indexOf(name) === idx);

    // 按实测名次重排：名单内的按名次，未列出的在原优先级后面（sort 稳定，相对顺序不变）。
    // 这一条就是"成功率高的排前面"的落地——fallback 只取第一个健康节点，谁在前面就用谁。
    const measuredRank = new Map(TELEGRAM_MEASURED_ORDER.map((name, i) => [name, i]));
    const telegramOrdered = [...telegramPool].sort((a, b) => {
        if (lxyRank(a) !== lxyRank(b)) return lxyRank(a) - lxyRank(b);
        const ia = measuredRank.get(a) ?? Number.MAX_SAFE_INTEGER;
        const ib = measuredRank.get(b) ?? Number.MAX_SAFE_INTEGER;
        return ia - ib;
    });

    // 成员上限 20：探测预算 = 成员数 × interval，20 × 60s ≈ 20 次/分钟，与之前 18 个同量级。
    // 留出余量给订阅里新出现的节点（它们排在队尾，等下一轮实测再往上提）。
    const TELEGRAM_MAX_MEMBERS = 20;
    const telegramProxies = telegramOrdered.length
        ? telegramOrdered.slice(0, TELEGRAM_MAX_MEMBERS)
        : [REJECT_TARGET];

    const regularNames = nonLandingNodes
        .filter((node) => !/bkup/i.test(node.name || ""))
        .map((node) => node.name)
        .filter(isNotNull);
    const backupNames = bkupNodes.map((node) => node.name).filter(isNotNull);
    const generalPool = (skipHongKong: boolean) => {
        const hongKong = new Set((countryNodes["香港"] || []).map((node) => node.name));
        const pool = [
            ...new Set([
                ...countryNames
                    .filter((country) => !skipHongKong || country !== "香港")
                    .flatMap((country) =>
                        countryNodes[country].map((node) => node.name).filter(isNotNull)
                    ),
                ...regularNames.filter((name) => !skipHongKong || !hongKong.has(name)),
                ...backupNames,
            ]),
        ];
        return pool.length ? pool.sort((a, b) => lxyRank(a) - lxyRank(b)) : [REJECT_TARGET];
    };
    // Video 独立按低延迟新加坡 BGP → 日本 → 香港排序，不再复用 下载专用 的低倍率美/英前置顺序。
    const bulkMembers = buildVideoMembers(nonLandingNodes);

    const groups: Array<ProxyGroup | null> = [
        // 1. 选择代理
        {
            name: PROXY_GROUPS.SELECT,
            icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Proxy.png`,
            type: "select",
            proxies: defaultSelector,
        },
        // 2. 手动选择（排除bkup节点，加bkup组入口）
        {
            name: PROXY_GROUPS.MANUAL,
            icon: `${CDN_URL}/gh/shindgewongxj/WHATSINStash@master/icon/select.png`,
            type: "select",
            proxies:
                regularNames.length || hasBkup
                    ? [...regularNames, ...(hasBkup ? [PROXY_GROUPS.BKUP] : [])]
                    : [REJECT_TARGET],
        },
        // 3. 自动选择
        {
            name: PROXY_GROUPS.AUTO,
            icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Auto.png`,
            type: "url-test",
            url: SPEEDTEST_URL,
            proxies: generalPool(false),
            interval: 60,
            tolerance: 20,
            lazy: true,
        },
        // 4. 故障转移（排除香港节点，HK易受GFW干扰不适合做fallback）
        // 花云整体故障时应尽快切至 bkup：短间隔探测、单次失败即切换。
        {
            name: PROXY_GROUPS.FALLBACK,
            icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Available_1.png`,
            type: "fallback",
            url: SPEEDTEST_URL,
            proxies: generalPool(true),
            interval: 60,
            timeout: 2500,
            "max-failed-times": 1,
            tolerance: 20,
            lazy: true,
        },
        // 4b. tagss浏览：TAG 优先，追加普通故障转移的具体非 TAG 候选（不嵌套组）。
        //     放 fallback 而不是 url-test：浏览要的是「稳定」，不是每次探测都换节点；
        //     fallback 只在当前节点真挂时才往后掉。手选依旧走 tagss专线。
        //     成员用**独立浏览池**（HK01 → SG03/02/01 → 欧美后排），与 AI/Google 池分开：
        //     浏览要低延迟，AI/Google 要账号安全，两者不能互相污染。
        //     健康检查换成小型公开 HTTPS 端点（Apple 68B / 200）：Google generate_204
        //     对香港出口并非总是稳定，Cloudflare 端点又可能撞验证页；该端点已实测
        //     香港/新加坡/日本均 200，且能正确认可香港 01。
        browseTagss && tagssBrowseOrdered.length > 0
            ? {
                  name: PROXY_GROUPS.TAGSS_BROWSE,
                  icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Airport.png`,
                  type: "fallback",
                  url: "https://www.apple.com/library/test/success.html",
                  "expected-status": "200",
                  interval: 60,
                  timeout: 5000,
                  "max-failed-times": 2,
                  lazy: true,
                  proxies: [
                      ...new Set([
                          ...tagssBrowseOrdered,
                          ...buildTagssBrowseBackups(generalPool(true)),
                      ]),
                  ],
              }
            : null,
        // 5. AI服务：默认使用 AI故障转移；手选候选也只列安全池里的具体节点，
        //    不再挂“美国节点”等地区组（组内会包含已知送中节点，成为绕过排除的路径）。
        {
            name: PROXY_GROUPS.AI_SERVICE,
            icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/ChatGPT.png`,
            type: "select",
            proxies: [PROXY_GROUPS.AI_FALLBACK, ...aiSafeMembers, ...tagssServiceChoice, ...serviceResidentialChoice],
        },
        // 6. Telegram：独立 fallback 组。以 Telegram Bot API 本身作为健康检查目标，
        //    第一次实际连接失败即触发复检；保持 fallback 而非 url-test，避免稳定时主动换节点。
        //    2026-10-23 用户要求关掉 lazy 做预热：闲置后第一条连接不再撞死节点干等 2.5s。
        //
        //    2026-10-29 晚高峰事故：interval 300s 意味着节点在 Telegram 这条路上变差后，
        //    要等最多 5 分钟才复检换人，期间网关约四成请求报 Timed out/ConnectError
        //    （同节点访问 google/github 仍 0.16–0.7s —— 是到 Telegram DC 的路径差，不是代理坏了）。
        //    改法：成员砍到 10 个 + interval 60s。探测预算 = 10/60s ≈ 10 次/分钟，
        //    与原来 51/300s 基本相同，但发现退化从 ≤300s 缩到 ≤60s。
        {
            name: PROXY_GROUPS.TELEGRAM,
            icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Telegram.png`,
            type: "fallback",
            // 2026-11-08：健康检查探针换成 /bot（稳定 404）。原来探 https://api.telegram.org
            // 并期望 404，但该路径现在 302 到 core.telegram.org，状态码对不上 → 探针判死、
            // 节点在 alive/dead 之间反复跳，fallback 每分钟换一次节点，MTProto 长连接被打断，
            // 用户侧表现为「一卡一卡、丢消息」。/bot 实测 GET/HEAD 都稳定 404。
            url: "https://api.telegram.org/bot",
            "expected-status": "404",
            interval: 60,
            timeout: 5000,
            "max-failed-times": 2,
            lazy: false,
            proxies: telegramProxies,
        },
        // 7. 前置代理 (conditional)
        landing
            ? {
                  name: PROXY_GROUPS.FRONT_PROXY,
                  icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Area.png`,
                  type: "select",
                  proxies: frontProxySelector,
              }
            : null,
        // 8. 落地节点 (conditional)
        landing
            ? {
                  name: PROXY_GROUPS.LANDING,
                  icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Airport.png`,
                  type: "select",
                  proxies: landingNodes.map((node) => node.name).filter(isNotNull),
              }
            : null,
        // 9. 静态资源
        {
            name: PROXY_GROUPS.STATIC_RESOURCES,
            icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Cloudflare.png`,
            type: "select",
            proxies: defaultProxies,
        },
        // 10. 谷歌服务：与 AI服务共用同一安全出口池（已知送中节点全部排除）。
        //     默认入口是 Google故障转移（同池具体节点 + Google 健康检查），避免 select 停在
        //     某个已失效的节点上；安全池为空时 REJECT，不回落到通用美国组。
        {
            name: PROXY_GROUPS.GOOGLE,
            icon: `${CDN_URL}/gh/Orz-3/mini@master/Color/Google.png`,
            type: "select",
            proxies: [PROXY_GROUPS.GOOGLE_FALLBACK, ...googleSafeProxies, ...tagssServiceChoice, ...serviceResidentialChoice],
        },
        // 11. 微软服务
        {
            name: PROXY_GROUPS.MICROSOFT,
            icon: `${CDN_URL}/gh/powerfullz/override-rules@master/icons/Microsoft_Copilot.png`,
            type: "select",
            proxies: defaultProxies,
        },
        // 12. 哔哩哔哩
        {
            name: PROXY_GROUPS.BILIBILI,
            icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/bilibili.png`,
            type: "select",
            proxies: hasTW && hasHK ? ["DIRECT", `台湾节点`, `香港节点`] : defaultProxiesDirect,
        },
        // 13. Xbox
        {
            name: PROXY_GROUPS.XBOX,
            icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Xbox.png`,
            type: "select",
            proxies: defaultProxies,
        },
        // 14. Github
        {
            name: PROXY_GROUPS.GITHUB,
            icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/GitHub.png`,
            type: "select",
            proxies: defaultProxies,
        },
        // 15. Video
        {
            name: PROXY_GROUPS.VIDEO,
            icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/YouTube.png`,
            type: "fallback",
            url: "https://www.youtube.com/generate_204",
            "expected-status": "204",
            interval: 120,
            timeout: 5000,
            lazy: true,
            proxies: bulkMembers.length ? bulkMembers : [REJECT_TARGET],
        },
        // 15a. 下载专用：批量下载主机的专属出口（fallback，纯 LXY，不含 tagss）。
        //      用 fallback 保证一个大文件不会因中途竞速换节点而断；成员只放 LXY 常规节点，
        //      不进任何浏览缺省。组为空（订阅里没有 LXY）时不生成，规则也随之不生成。
        downloadMembers.length > 0
            ? {
                  name: PROXY_GROUPS.DOWNLOAD,
                  icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Download.png`,
                  type: "fallback",
                  url: SPEEDTEST_URL,
                  interval: 60,
                  timeout: 5000,
                  "max-failed-times": 2,
                  lazy: true,
                  proxies: downloadMembers,
              }
            : null,
        // 地区节点 (dynamic, placed between Video and LOW_COST)
        ...countryNames.map((country) => {
            const meta = countriesMeta[country];
            if (!meta) return null;
            const nodeSource = {
                proxies: countryNodes[country]?.map((n) => n.name).filter(isNotNull),
            };
            return buildGroupByType({
                name: `${country}${NODE_SUFFIX}`,
                icon: meta.icon,
                groupType,
                nodeSource,
            });
        }),
        // 15. 低倍率节点 (conditional)
        lowCostNodes.length > 0
            ? buildGroupByType({
                  name: PROXY_GROUPS.LOW_COST,
                  icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Lab.png`,
                  groupType,
                  nodeSource: {
                      proxies: lowCostNodes.map((node) => node.name).filter(isNotNull),
                  },
              })
            : null,
        // 15b. 备用节点 (conditional, url-test). 预热 bkup，避免外层故障转移进入时才开始测速。
        bkupNodes.length > 0
            ? {
                  name: PROXY_GROUPS.BKUP,
                  icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Available_1.png`,
                  type: "url-test",
                  url: SPEEDTEST_URL,
                  interval: 15,
                  tolerance: 20,
                  lazy: false,
                  proxies: bkupNodes.map((node) => node.name).filter(isNotNull),
              }
            : null,
        // 15c. tagss专线 (conditional, select)：手选组，含全部 tagss 地区（日本/韩国/港台/
        //      澳新/东南亚/欧洲等），给「偶尔切到指定地区购物」用。select 永不健康检查、
        //      不进任何自动池，只能手动选；无 health check = 不耗探测流量。
        tagssSelectMembers.length > 0
            ? {
                  name: PROXY_GROUPS.TAGSS_SELECT,
                  icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Airport.png`,
                  type: "select",
                  proxies: [...tagssSelectMembers, PROXY_GROUPS.FALLBACK],
              }
            : null,
        tagssHighRateMembers.length > 0
            ? {
                  name: PROXY_GROUPS.TAGSS_HIGH_RATE,
                  icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Airport.png`,
                  type: "select",
                  proxies: [...tagssHighRateMembers, PROXY_GROUPS.FALLBACK],
              }
            : null,
        // 15d. 住宅入口 + 住宅代理 (conditional, select)：URnetwork 免费版美国家宽出口。
        //      出口 IP 会随提供商下线而变，所以只手选、无健康检查、**不进任何自动池**。
        //      `住宅入口` 是链式 UR 节点（dialer-proxy）的首跳：国内直连 UR 边缘时通时断，
        //      经 LXY 美国节点做首跳实测稳定且出口不变（2026-12-08 隔离实例验证）。
        urnetworkMembers.length > 0
            ? {
                  name: PROXY_GROUPS.URNETWORK_ENTRY,
                  icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Airport.png`,
                  type: "select",
                  proxies: urnetworkEntryMembers.length > 0 ? urnetworkEntryMembers : ["DIRECT"],
              }
            : null,
        urnetworkMembers.length > 0
            ? {
                  name: PROXY_GROUPS.URNETWORK_SELECT,
                  icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Airport.png`,
                  type: "select",
                  proxies: urnetworkMembers,
              }
            : null,
        // 16. E-Hentai
        {
            name: PROXY_GROUPS.EHENTAI,
            icon: `${CDN_URL}/gh/powerfullz/override-rules@master/icons/Ehentai.png`,
            type: "select",
            proxies: defaultProxies,
        },
        // 17. 广告拦截
        {
            name: PROXY_GROUPS.AD_BLOCK,
            icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/AdBlack.png`,
            type: "select",
            proxies: ["REJECT", "REJECT-DROP", "DIRECT"],
        },
        // 18. Final
        {
            name: PROXY_GROUPS.FINAL,
            icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Final.png`,
            type: "select",
            proxies: [PROXY_GROUPS.SELECT, "DIRECT"],
        },
        // AI故障转移固定放在所有策略组最后；成员是同一安全池的具体节点（优先节点置顶），
        // 不再嵌 bkup 组——嵌套组会绕开已登记风险节点的排除。
        {
            name: PROXY_GROUPS.AI_FALLBACK,
            icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/ChatGPT.png`,
            type: "fallback",
            url: SPEEDTEST_URL,
            proxies: aiSafeMembers,
            interval: 60,
            tolerance: 20,
            lazy: true,
        },
        // Google故障转移：与 AI 同一安全池（优先节点置顶），健康检查打 Google 自身端点，
        // 避免 select 默认停在已失效的节点上。
        {
            name: PROXY_GROUPS.GOOGLE_FALLBACK,
            icon: `${CDN_URL}/gh/Orz-3/mini@master/Color/Google.png`,
            type: "fallback",
            url: "https://www.google.com/generate_204",
            proxies: googleSafeProxies.length > 0 ? googleSafeProxies : [REJECT_TARGET],
            interval: 60,
            tolerance: 20,
            lazy: true,
        },
    ];

    const finalGroups = groups.filter(isNotNull);
    // 只有 browse=tagss 的产物按用途聚类展示；默认产物保持原组序，避免路由/UI 漂移。
    return browseTagss ? orderGroupsByPurpose(finalGroups) : finalGroups;
}
