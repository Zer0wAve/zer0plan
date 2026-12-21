/*!
powerfullz 的 Substore 订阅转换脚本
https://github.com/powerfullz/override-rules

支持的传入参数：
- grouptype: 地区代理组类型（0=select 手动选择, 1=url-test 自动测速, 2=load-balance 负载均衡，默认 0）
  - 向后兼容：若未传 grouptype 但传了 loadbalance，则 loadbalance=true 映射为 grouptype=2，loadbalance=false 映射为 grouptype=1
- landing: auto-detected from nodes with `dialer-proxy` field; no user parameter needed
- ipv6: 启用 IPv6 支持（默认 false）
- tun: 启用 TUN 模式（默认 false）
- full: 输出完整配置（适合纯内核启动，默认 false）
- keepalive: 启用 tcp-keep-alive（默认 false）
- fakeip: DNS 使用 FakeIP 模式（默认 true；传 false 时为 RedirHost）
- threshold: 地区节点数量小于该值时不显示分组 (默认 0)
- regex: 仅保留前置代理兼容行为；地区组与低倍率组显式枚举，避免吸入 TagSS 或已知死点。
- process: 加入桌面端 PROCESS-NAME 直连规则（默认 false；iOS Stash 保持关闭）
- telegram: 传 manual 时 Telegram 组纳入「实验性」低倍率节点并置顶（手机在 Telegram 内看视频省流量；默认排除）

源码已迁移至 `src/*.ts`。
*/

import { CDN_URL, PROXY_GROUPS } from "./constants";
import { parseBool } from "./utils";
import { buildFeatureFlags } from "./args";
import {
    buildDownloadMembers,
    buildProxyGroups,
    buildTagssBrowsePool,
    buildTagssPool,
} from "./proxy_groups";
import {
    getActiveCountryNames,
    parseBkupNodes,
    parseCountries,
    parseLowCost,
    parseNodesByLanding,
    partitionTagssNodes,
    partitionUrnetworkNodes,
} from "./node_parser";
import { buildRules } from "./rules";
import { isLxyQuarantined, lxyRank } from "./lxy_health";
import { isDisabledNode } from "./node_policy";
import { ruleProviders } from "./rule_providers";
import { buildDns, snifferConfig } from "./dns";
import { buildTunConfig } from "./tun";
import { buildBaseLists } from "./selectors";
import type { ClashConfig, ScriptArgs } from "./types";

const geoxURL = {
    geoip: `${CDN_URL}/gh/MetaCubeX/meta-rules-dat@release/geoip.dat`,
    geosite: `${CDN_URL}/gh/MetaCubeX/meta-rules-dat@release/geosite.dat`,
    mmdb: `${CDN_URL}/gh/MetaCubeX/meta-rules-dat@release/country.mmdb`,
    asn: `${CDN_URL}/gh/MetaCubeX/meta-rules-dat@release/GeoLite2-ASN.mmdb`,
};

declare const $arguments: ScriptArgs;

function getRawArgs(): ScriptArgs {
    try {
        return $arguments;
    } catch {
        // console.log("[powerfullz 的覆写脚本] 未检测到传入参数，使用默认参数。");
        return {};
    }
}

function main(config: ClashConfig): ClashConfig {
    const rawArgs = getRawArgs();
    const {
        groupType,
        ipv6Enabled,
        fullConfig,
        keepAliveEnabled,
        fakeIPEnabled,
        regexFilter,
        tunEnabled,
        countryThreshold,
        processRulesEnabled,
        telegramManual,
        browseTagss,
        includeGlobal,
    } = buildFeatureFlags(rawArgs);

    if (!config.proxies || !Array.isArray(config.proxies)) {
        throw new Error("[powerfullz 的覆写脚本] 错误：Clash 配置中缺少有效的 proxies 字段");
    }
    config.proxies = config.proxies.filter((node) => !isDisabledNode(node.name));
    // Explicit per-product outage switch; upstream sources remain intact for rollback.
    const noTagss = parseBool(rawArgs.notagss);
    if (noTagss) {
        config.proxies = config.proxies.filter((node) => !node.name.startsWith("TAG-"));
    }
    // 先摘 URnetwork 住宅节点（只在手选组出现），再隔离 TagSS，再按标签分手选组；
    // 只有原先获准的 1x 标签能进入自动池。
    const { urnetworkNodes, regularNodes: withoutUrnetwork } = partitionUrnetworkNodes(
        config.proxies
    );
    const { tagssNodes: allTagssNodes, regularNodes } = partitionTagssNodes(withoutUrnetwork);
    const isHighRate = (name: string) => Number(/丨(\d+(?:\.\d+)?)x\s/u.exec(name)?.[1]) > 1;
    const tagssNodes = allTagssNodes.filter(({ name }) => !isHighRate(name));
    const tagssAutoNodes = tagssNodes.filter(({ name }) => name.includes("丨1x "));
    const tagssHighRateMembers = [
        ...new Set(allTagssNodes.map(({ name }) => name).filter(isHighRate)),
    ];
    const quarantined = regularNodes.filter((node) => isLxyQuarantined(node.name));
    const eligibleNodes = regularNodes
        .filter((node) => !isLxyQuarantined(node.name))
        .sort((a, b) => lxyRank(a.name) - lxyRank(b.name));
    const { landingNodes, nonLandingNodes } = parseNodesByLanding(eligibleNodes);
    const landing = landingNodes.length > 0 && nonLandingNodes.length > 0;
    // 无落地节点时也只从 regularNodes 分组，不能回落到 config.proxies（会把 tagss 吸进地区组）。
    const effectiveNodes = landing ? nonLandingNodes : eligibleNodes;
    const { bkupNodes, activeNodes } = parseBkupNodes(effectiveNodes);
    const countryNodes = parseCountries(activeNodes);
    const lowCostNodes = parseLowCost(activeNodes);
    const countryNames = getActiveCountryNames(countryNodes, countryThreshold);

    // 浏览缺省（browse=tagss）只对显式传参的产品生效；WSL/NAS/公开订阅默认保持原状。
    // tagss 池为空时自动退回原缺省（故障转移），不会把浏览打成 REJECT。
    const tagssOrdered = buildTagssPool(tagssAutoNodes);
    // 浏览池与 AI/Google 池相互独立：浏览用 HK01 优先，AI/Google 仍按账号安全实测序。
    const tagssBrowseOrdered = buildTagssBrowsePool(tagssAutoNodes);
    const tagssBrowseEnabled = browseTagss && tagssBrowseOrdered.length > 0;
    const downloadMembers = buildDownloadMembers(effectiveNodes);
    // 住宅代理手选组成员 = 全部 UR- 节点（链式版与直连版都在，由用户手选）。
    const urnetworkMembers = [
        ...new Set(
            urnetworkNodes.map((node) => node.name).filter((name): name is string => Boolean(name))
        ),
    ];
    // 住宅入口 = 链式 UR 节点的首跳候选：只收 LXY 美国节点（到美国出口最短），按现有名次排。
    const urnetworkEntryMembers = eligibleNodes
        .filter((node) => /^LXY-.*美国/u.test(node.name || ""))
        .map((node) => node.name)
        .filter((name): name is string => Boolean(name));

    const {
        defaultProxies,
        defaultProxiesDirect,
        defaultSelector,
        defaultFallback,
        frontProxySelector,
    } = buildBaseLists({
        landing,
        lowCostNodes,
        countryNames,
        nonLandingNodes,
        regexFilter,
        hasTagss: tagssNodes.length > 0,
        hasTagssHighRate: tagssHighRateMembers.length > 0,
        hasTagssBrowse: tagssBrowseEnabled,
        hasUrnetwork: urnetworkMembers.length > 0,
    });

    const proxyGroups = buildProxyGroups({
        regexFilter,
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
        browseTagss: tagssBrowseEnabled,
        downloadMembers,
        urnetworkMembers,
        urnetworkEntryMembers,
        defaultProxies,
        defaultProxiesDirect,
        defaultSelector,
        defaultFallback,
        frontProxySelector,
        telegramManual,
    });

    // Outage mode uses approved account backups or REJECT; residential remains manual only.
    if (noTagss && urnetworkMembers.length > 0) {
        for (const group of proxyGroups) {
            if ([PROXY_GROUPS.AI_SERVICE, PROXY_GROUPS.GOOGLE].includes(group.name as typeof PROXY_GROUPS.AI_SERVICE)) {
                group.proxies?.push(PROXY_GROUPS.URNETWORK_SELECT);
            }
        }
    }
    if (quarantined.length) {
        proxyGroups.push({
            name: "LXY待复测",
            type: "select",
            proxies: quarantined.map((node) => node.name),
        });
    }
    const globalProxies = proxyGroups.map((item) => String(item.name));
    // `GLOBAL`（include-all）只给 mihomo/Sparkle；Stash 传 `global=false` 不生成（见 args.ts）。
    if (includeGlobal) {
        proxyGroups.push({
            name: PROXY_GROUPS.GLOBAL,
            icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Global.png`,
            "include-all": true,
            type: "select",
            proxies: globalProxies,
        });
    }

    const finalRules = buildRules({
        processRulesEnabled,
        countryNames,
        downloadGroup: downloadMembers.length > 0 ? PROXY_GROUPS.DOWNLOAD : undefined,
    });

    return {
        ...(fullConfig && {
            "mixed-port": 7890,
            "redir-port": 7892,
            "tproxy-port": 7893,
            "routing-mark": 7894,
            "allow-lan": true,
            "bind-address": "*",
            ipv6: ipv6Enabled,
            mode: "rule",
            "unified-delay": true,
            "tcp-concurrent": true,
            "find-process-mode": processRulesEnabled ? "strict" : "off",
            "log-level": "info",
            "geodata-loader": "standard",
            "external-controller": ":9999",
            "disable-keep-alive": !keepAliveEnabled,
            profile: { "store-selected": true },
        }),
        ...(processRulesEnabled && { "find-process-mode": "strict" as const }),
        rules: finalRules,
        sniffer: snifferConfig,
        dns: buildDns({ fakeIPEnabled, ipv6Enabled }),
        tun: buildTunConfig(tunEnabled),
        "geodata-mode": true,
        "geox-url": geoxURL,
        "proxy-groups": proxyGroups,
        "rule-providers": ruleProviders,
        proxies: config.proxies,
    };
}

(globalThis as Record<string, unknown>).main = main;
