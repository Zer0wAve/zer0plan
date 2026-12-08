import { NODE_SUFFIX, PROXY_GROUPS } from "./constants";
import { buildList } from "./utils";
import type { BaseLists, BuildBaseListsInput } from "./types";

/**
 * 根据当前功能开关和节点信息，构建各代理组所需的基础代理列表。
 * @param input - 构建基础列表所需的输入参数
 * @param input.landing - 是否存在落地节点
 * @param input.lowCostNodes - 低价节点名称列表
 * @param input.countryNames - 纯地区名数组（不含后缀）
 * @param input.nonLandingNodes - 非落地节点名称列表（仅在非正则过滤模式下使用）
 * @param input.regexFilter - 是否使用正则过滤模式
 * @returns 包含各场景下代理列表的 `BaseLists` 对象
 */
export function buildBaseLists({
    landing,
    lowCostNodes,
    countryNames,
    nonLandingNodes,
    regexFilter,
    hasTagss,
    hasTagssHighRate,
    hasTagssBrowse,
    hasUrnetwork,
}: BuildBaseListsInput): BaseLists {
    const suffixedCountryNames = countryNames.map((c) => c + NODE_SUFFIX);
    const lowCost = lowCostNodes.length > 0;
    // tagss专线 手选组入口：有 tagss 节点时挂进 选择代理，用户可临时把全局出口切到指定地区。
    const tagssEntry = hasTagss ? [PROXY_GROUPS.TAGSS_SELECT] : [];
    // 浏览缺省：browse=tagss 的产品把纯 tagss 自动组放到首位（手选仍可用 tagss专线）。
    const tagssBrowseEntry = hasTagssBrowse ? [PROXY_GROUPS.TAGSS_BROWSE] : [];
    // 住宅代理 手选组入口：只在有 UR 节点时挂进 选择代理；它不是任何自动组的成员。
    const urnetworkEntry = hasUrnetwork ? [PROXY_GROUPS.URNETWORK_SELECT] : [];

    const defaultSelector = buildList(
        ...tagssBrowseEntry,
        PROXY_GROUPS.FALLBACK,
        PROXY_GROUPS.AUTO,
        landing && PROXY_GROUPS.LANDING,
        suffixedCountryNames,
        lowCost && PROXY_GROUPS.LOW_COST,
        tagssEntry,
        hasTagssHighRate && PROXY_GROUPS.TAGSS_HIGH_RATE,
        ...urnetworkEntry,
        PROXY_GROUPS.MANUAL,
        "DIRECT"
    );

    const defaultProxies = buildList(
        PROXY_GROUPS.SELECT,
        landing && PROXY_GROUPS.LANDING,
        suffixedCountryNames,
        lowCost && PROXY_GROUPS.LOW_COST,
        PROXY_GROUPS.MANUAL,
        "DIRECT"
    );

    const defaultProxiesDirect = buildList(
        "DIRECT",
        landing && PROXY_GROUPS.LANDING,
        suffixedCountryNames,
        lowCost && PROXY_GROUPS.LOW_COST,
        PROXY_GROUPS.SELECT,
        PROXY_GROUPS.MANUAL
    );

    const defaultFallback = buildList(landing && PROXY_GROUPS.LANDING, suffixedCountryNames);

    const frontProxySelector = buildList(
        suffixedCountryNames,
        "DIRECT",
        !regexFilter && nonLandingNodes.map((node) => node.name).filter(Boolean)
    );

    return {
        defaultProxies,
        defaultProxiesDirect,
        defaultSelector,
        defaultFallback,
        frontProxySelector,
    };
}
