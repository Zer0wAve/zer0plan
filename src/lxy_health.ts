import snapshot from "./lxy-health.json";
import { isUnreachableNode } from "./node_policy";

const states: Readonly<Record<string, string>> = snapshot;

export function isLxyQuarantined(name: string): boolean {
    if (!name.startsWith("LXY-")) return false;
    const recent = states[name];
    // Preserve the known-bad baseline until two sound visits prove recovery.
    return recent === "quarantined" || (recent !== "healthy" && isUnreachableNode(name));
}

export function lxyRank(name: string): number {
    if (!name.startsWith("LXY-")) return 0;
    return states[name] === "healthy" ? 0 : states[name] === "degraded" ? 2 : 1;
}
