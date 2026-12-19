import { parseBool, parseNumber } from "./utils";
import type { FeatureFlags, GroupType, ScriptArgs } from "./types";

/**
 * 解析 grouptype 参数，支持向后兼容旧 loadbalance 参数。
 * - 优先使用 `grouptype`（0=select, 1=url-test, 2=load-balance）
 * - 若 `grouptype` 不存在但 `loadbalance` 存在：true→2, false→1
 * - 均不存在时默认为 1（url-test）
 * - 非法值回退为 1
 * @param args - 从外部脚本环境传入的原始参数对象
 * @returns 解析后的代理组类型：0=select, 1=url-test, 2=load-balance
 */
function parseGroupType(args: ScriptArgs): GroupType {
    if (parseBool(args.loadbalance)) return 2; // 兼容旧参数：loadbalance=true 等价于 grouptype=2 (load-balance)
    const raw = parseNumber(args.grouptype, 1);
    if (raw === 0 || raw === 1 || raw === 2) return raw;
    return 1;
}

/**
 * 解析传入的脚本参数，并将其转换为内部使用的功能开关（feature flags）。
 * @param args - 从外部脚本环境（如 Substore）传入的原始参数对象
 * @returns 经过解析和类型转换后的功能开关集合 `FeatureFlags`
 */
export function buildFeatureFlags(args: ScriptArgs): FeatureFlags {
    return {
        groupType: parseGroupType(args),
        ipv6Enabled: parseBool(args.ipv6),
        fullConfig: parseBool(args.full),
        keepAliveEnabled: parseBool(args.keepalive),
        fakeIPEnabled: parseBool(args.fakeip, true),
        regexFilter: parseBool(args.regex),
        tunEnabled: parseBool(args.tun),
        processRulesEnabled: parseBool(args.process),
        telegramManual: String(args.telegram ?? "").toLowerCase() === "manual",
        // 浏览缺省开关：只有显式 `browse=tagss` 才改，默认保持原状（WSL/NAS/公开订阅不受影响）。
        browseTagss: String(args.browse ?? "").toLowerCase() === "tagss",
        // `GLOBAL` 兜底组开关：默认生成（mihomo/Sparkle 惯例）。传 `global=false` 时不生成——
        // Stash 的 `include-all` 会把所有顶层节点吸进 GLOBAL，而 Stash 的 dialer-proxy 环路
        // 检测会把「上游组 → 节点 → GLOBAL → 含该节点的组」判成环（2026-12-19 Stash 实测报
        // 「loop is detected in dialer-proxy」）。GLOBAL 不被任何规则/组引用，Stash 端去掉无损。
        includeGlobal: parseBool(args.global, true),
        countryThreshold: parseNumber(args.threshold, 2),
    };
}
