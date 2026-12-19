export interface ScriptArgs {
    grouptype?: string;
    loadbalance?: string;
    ipv6?: string;
    full?: string;
    keepalive?: string;
    fakeip?: string;
    regex?: string;
    threshold?: string;
    tun?: string;
    process?: string;
    telegram?: string;
    /** `browse=tagss`：未命中规则的网页默认走 `tagss浏览`（纯 tagss 自动组）。 */
    browse?: string;
    /** Explicit outage mode: remove TAG- nodes without changing other profiles. */
    notagss?: string;
    /** `global=false`：不生成 `GLOBAL` 兜底组（Stash 端用，见 FeatureFlags.includeGlobal）。 */
    global?: string;
}

export type GroupType = 0 | 1 | 2;

export interface FeatureFlags {
    groupType: GroupType;
    ipv6Enabled: boolean;
    fullConfig: boolean;
    keepAliveEnabled: boolean;
    fakeIPEnabled: boolean;
    regexFilter: boolean;
    countryThreshold: number;
    tunEnabled: boolean;
    processRulesEnabled: boolean;
    telegramManual: boolean;
    browseTagss: boolean;
    /** 是否生成 `GLOBAL`（include-all）兜底组；默认 true，Stash 产物传 `global=false` 关掉。 */
    includeGlobal: boolean;
}

export interface ProxyNode {
    name: string;
    type?: string;
    server?: string;
    port?: number;
    [key: string]: unknown;
}

export type ProxyGroupType = "select" | "url-test" | "load-balance" | "fallback";

export type LoadBalanceStrategy = "sticky-sessions" | "consistent-hashing" | "round-robin";

export interface BaseProxyGroup {
    name: string;
    icon?: string;
    proxies?: string[];
    "include-all"?: boolean;
    filter?: string;
    "exclude-filter"?: string;
    lazy?: boolean;
}

export interface SelectProxyGroup extends BaseProxyGroup {
    type: "select";
}

export interface UrlTestProxyGroup extends BaseProxyGroup {
    type: "url-test";
    url: string;
    interval: number;
    tolerance: number;
}

export interface LoadBalanceProxyGroup extends BaseProxyGroup {
    type: "load-balance";
    url: string;
    interval: number;
    tolerance: number;
    strategy: LoadBalanceStrategy;
}

export interface FallbackProxyGroup extends BaseProxyGroup {
    type: "fallback";
    url: string;
    interval: number;
    tolerance?: number;
    timeout?: number;
    "max-failed-times"?: number;
    "expected-status"?: string;
}

export type ProxyGroup =
    SelectProxyGroup | UrlTestProxyGroup | LoadBalanceProxyGroup | FallbackProxyGroup;

export interface SnifferProtocolConfig {
    ports: number[];
}

export interface SnifferConfig {
    sniff: {
        TLS?: SnifferProtocolConfig;
        HTTP?: SnifferProtocolConfig;
        QUIC?: SnifferProtocolConfig;
    };
    "override-destination": boolean;
    enable: boolean;
    "force-dns-mapping": boolean;
    "skip-domain": string[];
}

export interface TunConfig {
    enable: boolean;
    stack: "gvisor" | "system" | "mixed";
    device: string;
    "route-exclude-address": string[];
    "dns-hijack": string[];
    mtu: number;
}

export interface DnsConfig {
    enable: boolean;
    ipv6: boolean;
    "prefer-h3": boolean;
    "enhanced-mode": "redir-host" | "fake-ip";
    "default-nameserver": string[];
    nameserver: string[];
    fallback?: string[];
    "proxy-server-nameserver": string[];
    "fake-ip-filter"?: string[];
}

export type RuleProviderType = "http" | "file";
export type RuleProviderBehavior = "domain" | "classical" | "ipcidr";
export type RuleProviderFormat = "mrs" | "text" | "yaml";

export interface RuleProvider {
    type: RuleProviderType;
    behavior: RuleProviderBehavior;
    format: RuleProviderFormat;
    interval: number;
    url: string;
    path: string;
}

export interface GeoxUrl {
    geoip?: string;
    geosite?: string;
    mmdb?: string;
    asn?: string;
}

export interface ClashProfile {
    "store-selected"?: boolean;
    "store-fake-ip"?: boolean;
}

export interface ClashConfig {
    proxies?: ProxyNode[];
    "proxy-groups"?: ProxyGroup[];
    rules?: string[];
    "rule-providers"?: Record<string, RuleProvider>;
    dns?: DnsConfig;
    sniffer?: SnifferConfig;
    tun?: TunConfig;
    "geodata-mode"?: boolean;
    "geox-url"?: GeoxUrl;
    "mixed-port"?: number;
    "redir-port"?: number;
    "tproxy-port"?: number;
    "routing-mark"?: number;
    "allow-lan"?: boolean;
    "bind-address"?: string;
    ipv6?: boolean;
    mode?: "rule" | "global" | "direct";
    "unified-delay"?: boolean;
    "tcp-concurrent"?: boolean;
    "find-process-mode"?: "off" | "strict" | "always";
    "log-level"?: "info" | "warning" | "error" | "debug" | "silent";
    "geodata-loader"?: "standard" | "memconservative";
    "external-controller"?: string;
    "disable-keep-alive"?: boolean;
    profile?: ClashProfile;
}

export interface CountryMeta {
    weight?: number;
    pattern: string;
    icon: string;
    excludePattern?: string;
}

export interface CaseInsensitiveNodeMatcher {
    source: string;
    regex: RegExp;
    pattern: string;
}

export interface BaseLists {
    defaultProxies: string[];
    defaultProxiesDirect: string[];
    defaultSelector: string[];
    defaultFallback: string[];
    frontProxySelector: string[];
}

export interface BuildBaseListsInput {
    landing: boolean;
    lowCostNodes: ProxyNode[];
    countryNames: string[];
    nonLandingNodes: ProxyNode[];
    regexFilter: boolean;
    /** 是否存在 tagss 节点（决定 选择代理 是否挂 tagss专线 入口）。 */
    hasTagss: boolean;
    hasTagssHighRate: boolean;
    /** 是否存在可用的 `tagss浏览` 组（browse=tagss 且 tagss 池非空）。 */
    hasTagssBrowse: boolean;
    /** 是否存在 URnetwork 住宅节点（决定 选择代理 是否挂 住宅代理 入口）。 */
    hasUrnetwork: boolean;
}

export interface BuildProxyGroupsInput {
    regexFilter: boolean;
    groupType: GroupType;
    countryNames: string[];
    countryNodes: Record<string, ProxyNode[]>;
    lowCostNodes: ProxyNode[];
    bkupNodes: ProxyNode[];
    nonLandingNodes: ProxyNode[];
    landing: boolean;
    landingNodes: ProxyNode[];
    /** tagss 专线节点（前缀 TAG-），只进 AI/Google 池与 Discord 队尾。 */
    tagssNodes: ProxyNode[];
    tagssHighRateMembers: string[];
    /** tagss 专线池（按实测名次排序，已排除排除节点）。 */
    tagssOrdered: string[];
    /** tagss 浏览池（独立顺序：HK01 → SG03/02/01 → 欧美后排，已排除排除节点）。 */
    tagssBrowseOrdered: string[];
    /** 是否生成 `tagss浏览` 组（browse=tagss 且池非空）。 */
    browseTagss: boolean;
    /** `下载专用` 组成员（纯 LXY；空则不生成该组）。 */
    downloadMembers: string[];
    /** URnetwork 住宅节点名（前缀 UR-），只进 `住宅代理` 手选组。 */
    urnetworkMembers: string[];
    /** `住宅入口` 组成员：链式 UR 节点的 dialer-proxy 指向它（LXY 美国节点优先）。 */
    urnetworkEntryMembers: string[];
    defaultProxies: string[];
    defaultProxiesDirect: string[];
    defaultSelector: string[];
    defaultFallback: string[];
    frontProxySelector: string[];
    telegramManual: boolean;
}
