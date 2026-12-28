/**
 * 节点级 AI/Google 出口风险登记（单一权威名单）。
 *
 * AI/Google 自动池先用独立 TAG 实测池，再追加本文件明确批准的非 TAG 优先节点。
 * 非 TAG 候选必须在 AI_GOOGLE_PREFERRED_NODE_NAMES 中、实际存在且不在排除名单。
 * 通用 LXY、地区组、住宅与 DIRECT 不作为账号自动兜底；两类获准候选都缺失时 REJECT。
 * 本名单同时用于运行时排除与风险证据台账；新增风险不等于授权其他节点。
 *
 * 两类风险必须分开记，不能都写成「送中」：
 *
 * 1. `geoip-cn-confirmed`：实测出口被 Google 判为中国大陆
 *    （aicode.googleapis.com 返回 LOCATION_NOT_ELIGIBLE / `Detected location: CN`），
 *    且有实际链路（mihomo 选中节点）或日志关联到该节点。这是地理事实。
 * 2. `ai-google-symptom-precaution`：没有拿到 CN 判定，只有产品侧旁证
 *    （NotebookLM `location=unsupported`、google.com/searchdomaincheck 302 到
 *    hkredirect、连接超时）。它只证明该出口对 AI/Google 不可用或不可信，
 *    **不能**据此推断出口在中国大陆。
 *
 * 两类都从 AI服务 / 谷歌服务 排除（fail closed：宁可少一个候选，也不落回坏出口），
 * 所以排除行为不因标签纠正而改变。但证据等级不得混写：新增条目必须按实际证据
 * 归入对应 risk，禁止按地区、倍率、运营商或同批节点推断。节点仍保留在 proxies
 * 与普通组里，不删除、不改名（改名会破坏客户端已保存的选择缓存）。
 */
/** Explicitly disabled after confirmed failure; omit entirely, not a manual/quarantine trap. */
export const DISABLED_NODES: readonly string[] = [
    "LXY-🇸🇬新加坡专线01|BGP|流媒体",
    "TAG-🇭🇰 香港 01丨1x HK",
    "TAG-🇭🇰 香港 02丨1x HK",
];
export function isDisabledNode(name: string): boolean {
    return DISABLED_NODES.includes(name);
}

export type AiGoogleNodeRisk = "geoip-cn-confirmed" | "ai-google-symptom-precaution";

export interface AiGoogleExcludedNode {
    name: string;
    risk: AiGoogleNodeRisk;
    evidence: string;
}

export const AI_GOOGLE_EXCLUDED_NODES: readonly AiGoogleExcludedNode[] = [
    {
        name: "LXY-🇺🇸美国01|流媒体|0.1x",
        risk: "geoip-cn-confirmed",
        evidence:
            "2026-11-27 aicode.googleapis.com 返回 LOCATION_NOT_ELIGIBLE + Detected location: CN；mihomo 实际链路命中本节点",
    },
    {
        name: "LXY-🇺🇸美国洛杉矶01|流媒体|0.01x",
        risk: "geoip-cn-confirmed",
        evidence:
            "2026-11-27 AI故障转移 落到本节点后 aicode 复现 Detected location: CN（路由/日志关联）",
    },
    // 以下 8 个只有产品侧旁证：notebooklm location=unsupported、searchdomaincheck
    // 跳 hkredirect（或 000）、超时。没有 CN 判定，按 precaution 排除。
    {
        name: "LXY-🇺🇸美国洛杉矶02|流媒体|0.01x",
        risk: "ai-google-symptom-precaution",
        evidence: "notebooklm location=unsupported；searchdomaincheck hkredirect/000",
    },
    {
        name: "LXY-🇺🇸美国02|流媒体|0.1x",
        risk: "ai-google-symptom-precaution",
        evidence: "notebooklm location=unsupported；searchdomaincheck hkredirect",
    },
    {
        name: "LXY-🇺🇸美国03|流媒体|0.1x",
        risk: "ai-google-symptom-precaution",
        evidence: "notebooklm location=unsupported；searchdomaincheck hkredirect",
    },
    {
        name: "LXY-🇺🇸美国04|流媒体|0.1x",
        risk: "ai-google-symptom-precaution",
        evidence: "notebooklm location=unsupported；searchdomaincheck hkredirect",
    },
    {
        name: "LXY-🇺🇸美国05|流媒体|0.1x",
        risk: "ai-google-symptom-precaution",
        evidence: "notebooklm location=unsupported；searchdomaincheck hkredirect",
    },
    {
        name: "LXY-🇸🇬新加坡高速02|BGP|CTCUCM",
        risk: "ai-google-symptom-precaution",
        evidence: "notebooklm location=unsupported；searchdomaincheck hkredirect/超时",
    },
    {
        name: "LXY-🇸🇬新加坡高速04|BGP|CTCUCM",
        risk: "ai-google-symptom-precaution",
        evidence: "notebooklm location=unsupported；searchdomaincheck hkredirect/超时",
    },
    {
        name: "LXY-🇬🇧英国伦敦01|流媒体|0.1x",
        risk: "ai-google-symptom-precaution",
        evidence: "notebooklm location=unsupported；searchdomaincheck hkredirect/000",
    },
    {
        name: "LXY-🇯🇵日本专线01|BGP|流媒体",
        risk: "ai-google-symptom-precaution",
        evidence:
            "2026-12-01 11:41Z AI故障转移 落到本节点后 agy-cli/gemini-4-neon (aicode/daily-cloudcode-pa) 复现 FAILED_PRECONDITION (400): User location is not supported for the API use",
    },
];

/** 实测确证出口为中国大陆的节点（有 aicode CN 判定 + 链路关联）。 */
export const GEOIP_CN_CONFIRMED_NODES: readonly string[] = AI_GOOGLE_EXCLUDED_NODES.filter(
    (node) => node.risk === "geoip-cn-confirmed"
).map((node) => node.name);

/** 仅凭产品侧旁证排除的节点（未确证 CN，不得对外称「送中」）。 */
export const AI_GOOGLE_SYMPTOM_PRECAUTION_NODES: readonly string[] =
    AI_GOOGLE_EXCLUDED_NODES.filter((node) => node.risk === "ai-google-symptom-precaution").map(
        (node) => node.name
    );

/**
 * 获准的非 TAG 备用节点及验证等级。顺序即 TAG 实测池之后的故障转移顺序。
 *
 * - `real-model-verified`：真实模型/登录态下出文成功，可作 AI 首选。
 * - `anonymous-web-probe-only`：只做过匿名网页探测（重定向/状态码），
 *   未验证模型出文；放在池里可用，但不得与前者同等称为「实测干净」。
 */
export type AiGoogleVerification = "real-model-verified" | "anonymous-web-probe-only";

export interface AiGooglePreferredNode {
    name: string;
    verification: AiGoogleVerification;
    evidence: string;
}

export const AI_GOOGLE_PREFERRED_NODES: readonly AiGooglePreferredNode[] = [
    {
        name: "LXY-🇯🇵日本高速02|BGP|CUCM",
        verification: "anonymous-web-probe-only",
        evidence:
            "2026-12-22 当前隔离多目标实测（父任务提供）：google generate_204 204、notebooklm 301→notebook.google.com、searchdomaincheck 200=.google.com；未验证真实模型出文",
    },
    {
        name: "LXY-🇯🇵日本高速03|BGP|CUCM",
        verification: "anonymous-web-probe-only",
        evidence:
            "2026-12-22 当前隔离多目标实测（父任务提供）：google generate_204 204、notebooklm 301→notebook.google.com、searchdomaincheck 200=.google.com；未验证真实模型出文",
    },
    {
        name: "LXY-🇯🇵日本高速05|BGP|CUCM",
        verification: "anonymous-web-probe-only",
        evidence:
            "2026-12-22 当前隔离多目标实测（父任务提供）：google generate_204 204、notebooklm 301→notebook.google.com、searchdomaincheck 200=.google.com；未验证真实模型出文",
    },

];

/** 非 TAG 备用白名单；仅实际存在且未排除的节点可追加到 AI/Google 池。 */
export const AI_GOOGLE_PREFERRED_NODE_NAMES: readonly string[] = AI_GOOGLE_PREFERRED_NODES.map(
    (node) => node.name
);

/**
 * 实测「当前不可达」节点（与 AI/Google 出口风险无关，纯粹是链路事实）。
 *
 * 与 AI_GOOGLE_EXCLUDED_NODES 分开记：那份是「出口地区/风控」证据，这份是
 * 「这台机器打不通这个节点」——两者原因不同，混写会让人下次误以为节点被风控封了。
 *
 * 判据（缺一不可）：
 *  1. 客户端内核 `/proxies/<名>/delay` 对**至少两个不同目标**（探针 + 真实业务）连续失败；
 *  2. 用 TCP/TLS 直连该节点 server:port 复现同一失败（排除「只是探针 URL 被墙」）；
 *  3. 记录测量时间与目标，过期的条目要重新测，不要当成永久事实。
 *
 * 这些节点**不删除、不改名**（改名会破坏客户端已保存的选择缓存），只是不再进
 * 自动池、地区组与常用手选组。仍保留原始节点供 GLOBAL 诊断。
 *
 * 2026-12-03 01:0x 实测：54 个节点里 24 个三目标全灭、9 个间歇。其中 15 个集中在
 * cfyes.7770006/777078/7770008.xyz —— 国内 DNS（alidns/doh.pub）把这三个域名解析到
 * Cloudflare anycast 104.29.111.88（80/443/2053/8443 全端口 TCP 超时），而 1.1.1.1
 * 解析到 104.21.93.88 时同一节点 WS 握手 101 正常。即「同一批节点，坏在解析出的那个 IP」。
 * 换解析能救回它们，但那属于 DNS 层改动（影响所有代理 server 的解析路径），未在手机/NAS
 * 链路上验证前不动，只在这里把死点从自动池摘掉。
 */
export const UNREACHABLE_NODES: readonly string[] = [
    // cfyes.7770006.xyz（国内 DNS → 104.29.111.88，全端口不通）
    // 2026-12-03 复测：本批已由 proxy-server-nameserver-policy 救回 02/07（移出本名单），
    // 01/06 仍不稳定（真实请求 6/9），08/09 仍 0/9 —— 只移出两轮复测均 ≥8/9 的。
    "LXY-🇯🇵日本高速01|CTCU|0.5x",
    "LXY-🇯🇵日本高速06|BGP|CTCU",
    "LXY-🇯🇵日本高速08|BGP|CTCU",
    "LXY-🇯🇵日本高速09|BGP|CTCU",
    // cfyes.777078.xyz（同上）
    "LXY-🇺🇸美国高速01|CTCU|0.1x",
    "LXY-🇺🇸美国高速02|CTCU|0.1x",
    "LXY-🇺🇸美国高速03|CTCU|0.1x",
    "LXY-🇺🇸美国高速04|CTCU|0.1x",
    "LXY-🇺🇸美国高速05|CTCU|0.1x",
    "LXY-🇬🇧英国伦敦01|CTCU|0.1x",
    // cfyes.7770008.xyz（同上）
    "LXY-🇸🇬新加坡高速06|BGP|CTCU",
    "LXY-🇸🇬新加坡高速07|BGP|CTCU",
    "LXY-🇸🇬新加坡高速08|BGP|CTCU",
    // 香港住宅 IP 专线：aws-linkhy1..5 全部 TCP 不通（与 DNS 无关，直连即超时）
    "LXY-🇭🇰香港专线01|BGP|住宅IP",
    "LXY-🇭🇰香港专线02|BGP|住宅IP",
    "LXY-🇭🇰香港专线03|BGP|住宅IP",
    "LXY-🇭🇰香港专线04|BGP|住宅IP",
    "LXY-🇭🇰香港专线05|BGP|住宅IP",
    // 香港高速 01/02（aws-link1/2）
    "LXY-🇭🇰香港高速01|BGP|CMCU",
    "LXY-🇭🇰香港高速02|BGP|CMCU",
    // 日本高速04（aws-link20）、台湾专线01
    "LXY-🇯🇵日本高速04|BGP|CUCM",
    "LXY-🇨🇳台湾专线01|BGP|流媒体",
];

const UNREACHABLE_SET = new Set(UNREACHABLE_NODES.map((name) => name.trim()));

/** 是否为实测当前不可达节点（只用于把死点排除出自动选路池）。 */
export function isUnreachableNode(name?: string | null): boolean {
    return Boolean(name && UNREACHABLE_SET.has(name.trim()));
}

const EXCLUDED_SET = new Set(AI_GOOGLE_EXCLUDED_NODES.map((node) => node.name.trim()));

/** 是否为已登记风险节点（AI / Google 排除；不等于已确证送中）。 */
export function isAiGoogleExcludedNode(name?: string | null): boolean {
    return Boolean(name && EXCLUDED_SET.has(name.trim()));
}
