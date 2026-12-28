import type { CountryMeta } from "./types";
import { createCaseInsensitiveNodeMatcher } from "./utils";

export const NODE_SUFFIX = "节点";
export const CDN_URL = "https://cdn.jsdelivr.net";
export const SPEEDTEST_URL = "https://cp.cloudflare.com";
// AI/Google 安全池为空时的 fail-closed 目标：阻断，而不是回落到通用池或 DIRECT。
export const REJECT_TARGET = "REJECT";

export const LOW_COST_NODE_MATCHER = createCaseInsensitiveNodeMatcher(
    String.raw`0\.[0-5]|低倍率|省流|实验性`
);

/**
 * tagss 专线池：只供 AI/Google/Discord 三组使用，不进普通地区组、选择代理、Video、
 * Telegram —— 月流量 250G 要省着给 Google / AI 套餐（账号封锁与风控原因，LXY 多数
 * 出口已不可用于 Google）。SubStore 保留全量节点并打 `TAG-` 前缀；自动池只允许 1x。
 */
export const TAGSS_NODE_PREFIX = "TAG-";

/**
 * URnetwork 住宅代理节点（前缀 UR-）：免费版美国家宽出口，出口 IP 会随提供商下线而变。
 * 只做一个手选组挂在 选择代理 下；**不进任何自动池**（AI/Google/浏览/故障转移/Telegram/
 * 地区/低倍率/下载），否则出口一变，对出口敏感的服务会被静默换到另一条未知家宽。
 * 节点凭据只存 SubStore（私有后端），本仓只放前缀逻辑。
 */
export const URNETWORK_NODE_PREFIX = "UR-";

/** tagss 内部实测优先顺序：fallback 只取第一个健康节点，顺序即体验。 */
export const TAGSS_MEASURED_ORDER: readonly string[] = [
    // 2026-12-03 隔离实测（每节点 3 轮 generate_204 + notebooklm 干净度）：
    // 新加坡 03/02/01 全通且最低延迟（315/364/564ms，SG 出口，notebooklm 301 正常）
    "TAG-🇸🇬 新加坡 03丨1x SG",
    "TAG-🇸🇬 新加坡 02丨1x SG",
    "TAG-🇸🇬 新加坡 01丨1x SG",
    // 美国：洛杉矶 04 最稳（827ms，3/3，notebooklm 3/3），03/05/06、盐湖城次之
    "TAG-🇺🇸 美国-洛杉矶 04丨1x US",
    "TAG-🇺🇸 美国-洛杉矶 03丨1x US",
    "TAG-🇺🇸 美国-洛杉矶 05丨1x US",
    "TAG-🇺🇸 美国-洛杉矶 06丨1x US",
    "TAG-🇺🇸 美国-盐湖城丨1x US",
    // 英国 1x（846ms，3/3）
    "TAG-🇬🇧 英国丨1x GB",
    // 法国 1x（867ms，3/3）
    "TAG-🇫🇷 法国 01丨1x FR",
    "TAG-🇫🇷 法国 02丨1x FR",
    // 其余美国 1x（3/3，900–1600ms）
    "TAG-🇺🇸 美国-休斯顿丨1x US",
    "TAG-🇺🇸 美国-凤凰城丨1x US",
    "TAG-🇺🇸 美国-拉斯维加斯丨1x US",
    "TAG-🇺🇸 美国-费城丨1x US",
    "TAG-🇺🇸 美国-迈阿密丨1x US",
    "TAG-🇺🇸 美国-纽约 03丨1x US",
    "TAG-🇺🇸 美国-纽约 01丨1x US",
    "TAG-🇺🇸 美国-洛杉矶 01丨1x US",
    // 加拿大 1x（2053ms，3/3，延迟最高放最后）
    "TAG-🇨🇦 加拿大-家宽 02丨1x CA",
];

/** tagss 内实测不可用于 Google/AI 的节点（不进任何自动池；手选也不列）。 */
export const TAGSS_EXCLUDED_NODES: readonly string[] = [
    // 出口 IP 落在 185.220.239.x（已知 Tor 出口段），登 Google 账号易触发风控
    "TAG-🇯🇵 日本 01丨1x JP",
    "TAG-🇯🇵 日本 02丨1x JP",
    "TAG-🇯🇵 日本 03丨1x JP",
    // notebooklm 3/3 返回 location=unsupported（Google 判定地区不受支持）
    "TAG-🇩🇪 德国丨1x DE",
    // 实验节点：不稳定，不进自动池
    "TAG-🇺🇸 美国-实验节点丨1x US",
];

/** tagss 浏览池排除名单（日本 01/02/03 仅因 Tor 段对 AI/Google 排除，普通浏览允许）。 */
export const TAGSS_BROWSE_EXCLUDED_NODES: readonly string[] = [
    "TAG-🇩🇪 德国丨1x DE",
    "TAG-🇺🇸 美国-实验节点丨1x US",
];

/**
 * tagss **浏览池**独立优先顺序：浏览要低延迟网页体验，与 AI/Google 的账号安全口径不同。
 * 低延迟香港、新加坡、台湾、日本优先，美国节点按实测成功率与延迟后排；手选池与 AI/Google 不变。
 */
export const TAGSS_BROWSE_MEASURED_ORDER: readonly string[] = [
    "TAG-🇭🇰 香港家宽 01丨1x HK",
    "TAG-🇸🇬 新加坡 03丨1x SG",
    "TAG-🇸🇬 新加坡 02丨1x SG",
    "TAG-🇸🇬 新加坡 01丨1x SG",
    "TAG-🇹🇼 台湾 03丨1x TW",
    "TAG-🇹🇼 台湾 02丨1x TW",
    "TAG-🇹🇼 台湾 01丨1x TW",
    "TAG-🇭🇰 香港 03丨1x HK",
    "TAG-🇭🇰 香港家宽 03丨1x HK",
    "TAG-🇭🇰 香港家宽 02丨1x HK",
    // 日本 03/02/01：2026-12-28 隔离实测 4/4（apple/example ~415–509ms），仅用于普通浏览；
    // AI/Google 仍由 TAGSS_EXCLUDED_NODES 严格排除。
    "TAG-🇯🇵 日本 03丨1x JP",
    "TAG-🇯🇵 日本 02丨1x JP",
    "TAG-🇯🇵 日本 01丨1x JP",
    // 美国热门节点：按 2026-12-28 隔离实测成功率与首字节延迟排序（LA03 4/4 ~760ms、NY01/02 4/4 ~1.1s、
    // LA02 2/4、LA01 1/4、费城 0/4 排在 TAG 队尾，fallback 会在异常时自动跳过）。
    "TAG-🇺🇸 美国-洛杉矶 03丨1x US",
    "TAG-🇺🇸 美国-纽约 01丨1x US",
    "TAG-🇺🇸 美国-纽约 02丨1x US",
    "TAG-🇺🇸 美国-洛杉矶 02丨1x US",
    "TAG-🇺🇸 美国-洛杉矶 01丨1x US",
    "TAG-🇺🇸 美国-费城丨1x US",
];

/**
 * tagss 浏览池的非 TAG 逃生节点上限与优选顺序：
 * 只保留少量健康、低延迟的 LXY 非香港 BGP 节点作跨机场逃生，避免将全部 20+ LXY 节点塞进 tagss浏览。
 */
export const TAGSS_BROWSE_BACKUP_MAX = 6;

export const TAGSS_BROWSE_BACKUP_PREFERRED: readonly string[] = [
    "LXY-🇸🇬新加坡高速02|BGP|CTCUCM",
    "LXY-🇸🇬新加坡高速03|BGP|CTCUCM",
    "LXY-🇯🇵日本专线02|BGP|流媒体",
    "LXY-🇯🇵日本高速02|BGP|CUCM",
    "LXY-🇯🇵日本高速03|BGP|CUCM",
    "LXY-🇯🇵日本高速05|BGP|CUCM",
    "LXY-🇯🇵日本专线03|BGP|流媒体",
    "LXY-🇸🇬新加坡高速04|BGP|CTCUCM",
    "LXY-🇸🇬新加坡高速05|BGP|CTCUCM",
    "LXY-🇯🇵日本高速01|BGP|CUCM",
];

/**
 * 批量下载专用主机（`下载专用` 组，只放 LXY 常规节点）。
 *
 * 只收**不与正常网页共用**的精确主机：GitHub 的 release/LFS/tarball 主机、
 * HuggingFace 的 CDN/Xet 对象主机、PyPI 文件主机、Ollama 镜像仓库主机。
 * `github.com` / `huggingface.co` 主页与网页 API 一律不收（整站分到 LXY 会让
 * 正常网页绕过浏览缺省），`raw.githubusercontent.com` 也不收（与浏览 raw 文件共用）。
 *
 * tagss 的 250G 是浏览与 AI 的口粮，批量下载会一口吃光；这些主机必须钉在 LXY，
 * 且 `下载专用` 组里不放 tagss、不放 DIRECT/REJECT（宁可下载失败，也不烧 tagss）。
 */
export const DOWNLOAD_HOSTS: readonly string[] = [
    // GitHub：release 资源 / LFS / tarball（网页浏览仍走 GEOSITE,github）
    "objects.githubusercontent.com",
    "release-assets.githubusercontent.com",
    "codeload.github.com",
    // HuggingFace：模型文件 CDN 与 Xet 传输（huggingface.co 主页不收）
    "cdn-lfs.huggingface.co",
    "cdn-lfs-us-1.huggingface.co",
    "cdn-lfs-eu-1.huggingface.co",
    "cdn-lfs.hf.co",
    "cas-bridge.xethub.hf.co",
    "transfer.xethub.hf.co",
    // 包与镜像：pypi 文件主机、ollama 的 blob 仓库
    "files.pythonhosted.org",
    "registry.ollama.ai",
];

export const PROXY_GROUPS = {
    SELECT: "选择代理",
    MANUAL: "手动选择",
    AUTO: "自动选择",
    FALLBACK: "故障转移",
    AI_SERVICE: "AI服务",
    AI_FALLBACK: "AI故障转移",
    TELEGRAM: "Telegram",
    FRONT_PROXY: "前置代理",
    LANDING: "落地节点",
    STATIC_RESOURCES: "静态资源",
    GOOGLE: "谷歌服务",
    GOOGLE_FALLBACK: "Google故障转移",
    MICROSOFT: "微软服务",
    BILIBILI: "哔哩哔哩",
    XBOX: "Xbox",
    GITHUB: "Github",
    VIDEO: "Video",
    LOW_COST: "低倍率节点",
    // tagss 专线手选组：给「偶尔切到指定地区购物」用（日本/韩国/港台/澳新/东南亚/欧洲
    // 等小众地区都在这里），不进任何自动池，避免误耗 250G 专线流量。
    TAGSS_SELECT: "tagss专线",
    TAGSS_HIGH_RATE: "tagss高倍率",
    // URnetwork 住宅代理手选组（select，无健康检查）：只手动选，不进任何自动池。
    URNETWORK_SELECT: "住宅代理",
    // 链式 UR 节点的首跳（select）：UR 出口节点的 dialer-proxy 指向它。
    URNETWORK_ENTRY: "住宅入口",
    // 浏览缺省自动组（fallback，纯 tagss）：`browse=tagss` 的产品把它放在 选择代理 首位，
    // 让未命中规则的网页默认吃 tagss 而不是良云。手选仍走 `tagss专线`。
    TAGSS_BROWSE: "tagss浏览",
    // 批量下载专用（fallback，纯 LXY）：只给明确的下载主机与下载进程用，不进浏览缺省。
    DOWNLOAD: "下载专用",
    BKUP: "bkup",
    EHENTAI: "E-Hentai",
    AD_BLOCK: "广告拦截",
    GLOBAL: "GLOBAL",
    FINAL: "Final",
} as const;

/**
 * 各地区的元数据：`weight` 决定在代理组列表中的排列顺序（值越小越靠前，未设置则排末尾）；
 * `pattern` 是用于匹配节点名称的正则字符串；`icon` 为策略组图标 URL。
 */
export const countriesMeta: Record<string, CountryMeta> = {
    香港: {
        weight: 10,
        pattern:
            "香港|港|\\b(?:HK|hk)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Hong Kong|HongKong|hongkong|HONG KONG|HONGKONG|深港|HKG|九龙|Kowloon|新界|沙田|荃湾|葵涌|🇭🇰",
        icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Hong_Kong.png`,
    },
    澳门: {
        pattern: "澳门|\\b(?:MO|mo)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Macau|🇲🇴",
        icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Macao.png`,
    },
    台湾: {
        weight: 20,
        pattern:
            "台|新北|彰化|\\b(?:TW|tw)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Taiwan|TAIWAN|TWN|TPE|ROC|🇹🇼|🇼🇸",
        icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Taiwan.png`,
    },
    新加坡: {
        weight: 30,
        pattern:
            "新加坡|坡|狮城|\\b(?:SG|sg)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Singapore|SINGAPORE|SIN|🇸🇬",
        icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Singapore.png`,
    },
    日本: {
        weight: 40,
        pattern:
            "日本|川日|东京|大阪|泉日|埼玉|沪日|深日|\\b(?:JP|jp)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Japan|JAPAN|JPN|NRT|HND|KIX|TYO|OSA|关西|Kansai|KANSAI|🇯🇵",
        icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Japan.png`,
    },
    韩国: {
        weight: 45,
        pattern:
            "韩国|韩|韓|春川|Chuncheon|首尔|\\b(?:KR|kr)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Korea|KOREA|KOR|ICN|🇰🇷",
        icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Korea.png`,
    },
    美国: {
        weight: 50,
        pattern:
            "美国|美|波特兰|达拉斯|俄勒冈|凤凰城|费利蒙|硅谷|拉斯维加斯|洛杉矶|圣何塞|圣克拉拉|西雅图|芝加哥|纽约|亚特兰大|迈阿密|华盛顿|\\b(?:US|us)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|United States|UnitedStates|UNITED STATES|USA|America|AMERICA|JFK|EWR|IAD|ATL|ORD|MIA|NYC|LAX|SFO|SEA|DFW|SJC|🇺🇸",
        icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/United_States.png`,
        excludePattern: "美属|亚美尼亚|圣多美|普林西比",
    },
    加拿大: {
        weight: 55,
        pattern:
            "加拿大|渥太华|温哥华|卡尔加里|蒙特利尔|Montreal|\\b(?:CA|ca)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Canada|CANADA|CAN|YVR|YYZ|YUL|🇨🇦",
        icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Canada.png`,
    },
    英国: {
        weight: 60,
        pattern:
            "英国|伦敦|曼彻斯特|Manchester|\\b(?:UK|uk)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Britain|United Kingdom|UNITED KINGDOM|England|GBR|LHR|MAN|🇬🇧",
        icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/United_Kingdom.png`,
    },
    澳大利亚: {
        pattern: "澳洲|澳大利亚|\\b(?:AU|au)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Australia|🇦🇺",
        icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Australia.png`,
    },
    德国: {
        weight: 70,
        pattern:
            "德国|德|柏林|法兰克福|慕尼黑|Munich|\\b(?:DE|de)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Germany|GERMANY|DEU|MUC|🇩🇪",
        icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Germany.png`,
        excludePattern: "瓜德罗普",
    },
    法国: {
        weight: 80,
        pattern:
            "法国|法|巴黎|马赛|Marseille|\\b(?:FR|fr)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|France|FRANCE|FRA|CDG|MRS|🇫🇷",
        icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/France.png`,
        excludePattern: "法属|布基纳法索|法罗",
    },
    俄罗斯: {
        pattern: "俄罗斯|俄|\\b(?:RU|ru)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Russia|🇷🇺",
        icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Russia.png`,
        excludePattern: "埃塞俄比亚|白俄罗斯",
    },
    泰国: {
        pattern: "泰国|泰|\\b(?:TH|th)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Thailand|🇹🇭",
        icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Thailand.png`,
        excludePattern: "巴泰",
    },
    印度: {
        pattern: "印度|\\b(?:IN|in)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|India|🇮🇳",
        icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/India.png`,
        excludePattern: "印度洋",
    },
    马来西亚: {
        pattern: "马来西亚|马来|\\b(?:MY|my)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Malaysia|🇲🇾",
        icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Malaysia.png`,
    },
    阿根廷: {
        pattern:
            "阿根廷|布宜诺斯艾利斯|\\b(?:AR|ar)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Argentina|EZE|🇦🇷",
        icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Argentina.png`,
    },
    芬兰: {
        pattern:
            "芬兰|赫尔辛基|\\b(?:FI|fi)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Finland|HEL|🇫🇮",
        icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Finland.png`,
    },
    埃及: {
        pattern: "埃及|开罗|\\b(?:EG|eg)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Egypt|CAI|🇪🇬",
        icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Egypt.png`,
    },
    菲律宾: {
        pattern:
            "菲律宾|马尼拉|\\b(?:PH|ph)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Philippines|MNL|🇵🇭",
        icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Philippines.png`,
    },
    土耳其: {
        pattern:
            "土耳其|伊斯坦布尔|\\b(?:TR|tr)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Turkey|Türkiye|IST|🇹🇷",
        icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Turkey.png`,
    },
    乌克兰: {
        pattern: "乌克兰|基辅|\\b(?:UA|ua)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Ukraine|KBP|🇺🇦",
        icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Ukraine.png`,
    },
};
