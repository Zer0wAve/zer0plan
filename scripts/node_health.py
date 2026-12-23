#!/usr/bin/env python3
"""Low-volume LXY-only availability sampling; never probes TagSS or proxy server ports."""
import argparse
import fcntl
import hashlib
import json
import os
from pathlib import Path
import secrets
import socket
import subprocess
import tempfile
import time
import urllib.request
import yaml

HOME = Path('/home/hululu')
MIHOMO = HOME / 'workspace/mihomo'
SCRATCH = HOME / '.hermes/cache/scratch'
STATE = HOME / '.hermes/state/lxy-node-health.json'
MIN_GAP = 18 * 3600
GAP = 5
BATCH = 6
# A control is only kept as a sanity anchor while it can still reach both fixed
# targets; the ranked pool's head can go stale (dead nodes keep their names), so
# walk far enough down the pool to find a live one before failing closed.
CONTROL_CANDIDATES = 2
# 2026-12-07: cp.cloudflare.com 开始对本批 LXY 出口的 HEAD 请求返回 403（生产 mihomo
# 同一出口也一样），原先以它为首要探测点会把整轮判成控制失败。改用与 proxy-line-evaluation
# 一致的标准 captive-portal 端点 gstatic/generate_204；第二个点保留 Apple 以保持双源独立。
TARGETS = (('https://www.gstatic.com/generate_204', 204), ('https://www.apple.com/library/test/success.html', 200))
DAILY = 22 * 3600


class ProbeBlocked(RuntimeError):
    """单个节点的探测被目标以意外状态码拒绝（如 403）：算该节点这次失败，不代表整轮不可信。

    2026-12-07 修：此前任何意外状态码都直接 abort 整轮，一个出口 IP 被 Cloudflare
    拦成 403 就会让当天所有节点都拿不到评分（观察时间停在上一轮）。保留 429 全局 abort
    （限流时分数不可信），其余按节点失败记；控制节点若也全被挡，控制复测仍会 fail-closed。
    """


def candidates(proxies):
    return dict(sorted((p['name'], p) for p in proxies
                       if p['name'].startswith('LXY-') and not p.get('dialer-proxy')))


def needs_control_recheck(result):
    """整批都没打通任何目标时必须复验控制节点；有一个通了就说明本机路径可用。"""
    return bool(result) and not any(any(checks) for checks in result.values())


def classify(status, tunnel, expected):
    """把一次 curl 探测结果分成三类：限流（整轮不可信）、目标/出口被挡（该节点失败）、正常。

    429 仍然让整轮 abort；其余意外状态码只归因到这一个节点，由 measure() 记成失败。
    """
    if status == 429 or tunnel == 429:
        raise RuntimeError(f'rate limited ({status}/{tunnel}); scan aborted without updating scores')
    if status not in (0, expected) or tunnel not in (0, 200):
        raise ProbeBlocked(f'unexpected HTTP status {status}/{tunnel}')
    return status == expected and tunnel == 200


def observation(checks, durations):
    """A responsive but slow outlet is degraded, never mislabeled wholly dead."""
    return [*checks, all(checks) and max(durations, default=0) <= 3.0]


def evidence(old, identity, checks, now):
    if old.get('id') != identity:
        old = {}
    if 'at' in old and now - old['at'] < MIN_GAP:
        return old
    state = old.get('state', 'unknown')
    fails = 0 if any(checks) else old.get('fails', 0) + 1
    hits = old.get('hits', 0) + 1 if all(checks) else 0
    if fails >= 2 or (state == 'quarantined' and hits < 2):
        state = 'quarantined'
    elif hits >= 2 or (state == 'healthy' and all(checks)):
        state = 'healthy'
    else:
        state = 'degraded' if not all(checks) else 'unknown'
    return {'state': state, 'at': now, 'fails': fails, 'hits': hits, 'id': identity}


def projection(rows):
    return {name: row['state'] for name, row in sorted(rows.items())
            if name.startswith('LXY-') and row['state'] in {'healthy','degraded','quarantined'}}


def atomic_json(path, data):
    with tempfile.NamedTemporaryFile(mode='w', dir=path.parent, encoding='utf-8', delete=False) as fp:
        tmp = Path(fp.name)
        try:
            json.dump(data, fp, ensure_ascii=False, sort_keys=True, indent=2)
            fp.write('\n')
            fp.flush()
            os.fsync(fp.fileno())
            os.replace(tmp, path)
        finally:
            tmp.unlink(missing_ok=True)


def identity(node):
    return hashlib.sha256(json.dumps(node, sort_keys=True).encode()).hexdigest()


def sample(nodes, batch, controls, dns, on_network=lambda: None):
    """One authorized subscription connection at a time, only to two fixed public HTTPS URLs."""
    with tempfile.TemporaryDirectory(dir=SCRATCH, prefix='lxy-health-') as tmp:
        work = Path(tmp)
        with socket.socket() as a, socket.socket() as b:
            for sock in (a, b):
                sock.bind(('127.0.0.1', 0))
            port, ctl = (sock.getsockname()[1] for sock in (a, b))
        secret = secrets.token_urlsafe(32)
        selected = list(dict.fromkeys([*controls, *batch]))
        conf = {'mixed-port': port, 'bind-address': '127.0.0.1', 'allow-lan': False,
                'external-controller': f'127.0.0.1:{ctl}', 'secret': secret,
                'mode': 'rule', 'log-level': 'silent', 'dns': {
                    k: v for k, v in dns.items() if k in {'enable','ipv6','nameserver','default-nameserver',
                                                        'proxy-server-nameserver','proxy-server-nameserver-policy'}
                },
                'profile': {'store-selected': False}, 'proxies': [nodes[n] for n in selected],
                'proxy-groups': [{'name': 'NODE-HEALTH', 'type': 'select', 'proxies': selected}],
                'rules': ['MATCH,NODE-HEALTH']}
        (work/'config.yaml').write_text(yaml.safe_dump(conf, allow_unicode=True))
        p = subprocess.Popen([str(MIHOMO/'mihomo'), '-d', str(work)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        base = f'http://127.0.0.1:{ctl}'
        def api(path, data=None):
            req = urllib.request.Request(base+path, data=None if data is None else json.dumps(data).encode(),
                headers={'Authorization': 'Bearer '+secret, 'Content-Type': 'application/json'})
            if data is not None:
                req.method = 'PUT'
            with opener.open(req, timeout=2) as response:
                return response.read()
        previous = 0.0
        last_duration = 0.0
        def check(target):
            nonlocal previous, last_duration
            time.sleep(max(0, GAP - (time.monotonic() - previous)))
            previous = time.monotonic()
            url, expected = target
            out = subprocess.run(['curl','-q','--noproxy','','-x',f'http://127.0.0.1:{port}',
                '--silent','--connect-timeout','5','--max-time','8','--output','/dev/null',
                '--write-out','%{http_code} %{http_connect} %{time_starttransfer}',url], capture_output=True, text=True, timeout=10)
            fields = out.stdout.split()
            if len(fields) < 3:
                raise RuntimeError(f'curl probe malformed stdout (rc={out.returncode}); no score updates')
            status, tunnel = map(int, fields[:2])
            last_duration = float(fields[2])
            classify(status, tunnel, expected)
            if status == 0 and out.returncode not in (5,6,7,28,35,52,55,56,60,97):
                raise RuntimeError(f'curl probe error {out.returncode}; no score updates')
            return out.returncode == 0 and status == expected and tunnel == 200
        def measure(name, both=False):
            api('/proxies/NODE-HEALTH', {'name': name})
            if json.loads(api('/proxies/NODE-HEALTH'))['now'] != name:
                raise RuntimeError(f'failed to select proxy {name}')
            try:
                first = check(TARGETS[0])
                durations = [last_duration]
                if both and not first:
                    return [False, False]
                second = check(TARGETS[1])
                durations.append(last_duration)
                checks = [first, second]
                return checks if both else observation(checks, durations)
            except ProbeBlocked:
                return [False, False] if both else [False]
        try:
            for _ in range(30):
                try:
                    api('/version')
                    break
                except OSError:
                    if p.poll() is not None:
                        raise RuntimeError('isolated Mihomo failed to start') from None
                    time.sleep(.2)
            else:
                raise RuntimeError('isolated Mihomo controller not ready')
            on_network()
            verify_control(controls, measure)
            result = {n: measure(n) for n in batch}
            # 2026-12-07 改：只有「这一批全都没打通任何目标」时才复验控制节点，用来区分
            # 「本机/上游路径突然坏死」和「这些节点自己就是死的」。只要有一个节点打通了目标，
            # 本机路径已被证明可用，个别节点的失败就是它自己的问题，直接记分。
            # 原先将「任一失败」都触发单点控制复测，而 LXY 控制节点本身抖动频繁，复测一失败
            # 就整轮作废（自 12-06 起连续多日零评分）。
            if needs_control_recheck(result):
                verify_control(controls, measure)
            return result
        finally:
            p.terminate()
            try:
                p.wait(5)
            except subprocess.TimeoutExpired:
                p.kill()
                p.wait()


def select_control_nodes(groups, nodes, rows=None):
    # Walk the ranked concrete LXY pool, skipping nodes already quarantined, and
    # stop at a bounded number of candidates so a stale pool head cannot kill the
    # scan while keeping probe volume modest.
    pool = next((g.get('proxies', []) for g in groups if g['name'] == '故障转移'), [])
    quarantined = {name for name, row in (rows or {}).items() if row.get('state') == 'quarantined'}
    ordered = [name for name in dict.fromkeys(name for name in pool if name in nodes) if name not in quarantined]
    return ordered[:CONTROL_CANDIDATES]


def verify_control(controls, measure):
    for name in controls:
        if all(measure(name, both=True)):
            return name
    raise RuntimeError('LXY control nodes/targets failed; no score updates')


def run_scan(limit, *, bypass_cooldown=False):
    raw = yaml.safe_load((MIHOMO/'config.yaml').read_text())
    nodes = candidates(raw['proxies'])
    if len(nodes) < 6 or len(nodes) != sum(1 for p in raw['proxies'] if p['name'].startswith('LXY-') and not p.get('dialer-proxy')):
        raise RuntimeError('incomplete or duplicate LXY inventory; keeping previous state')
    prev: dict = json.loads(STATE.read_text()) if STATE.exists() else {'rows': {}}
    rows = prev['rows']
    now = int(time.time())
    if not bypass_cooldown and now - prev.get('attempted_at', 0) < DAILY:
        return prev, None
    by_age = sorted(nodes, key=lambda name: (rows.get(name, {}).get('at', 0), name))
    controls = select_control_nodes(raw['proxy-groups'], nodes, rows)
    if not controls:
        raise RuntimeError('no LXY control node configured')
    batch = by_age[:limit]
    # Debit the attempt immediately before the first external request.
    def debit():
        prev['attempted_at'] = now
        atomic_json(STATE, prev)
    observations = sample(nodes, batch, controls, raw['dns'], debit)
    for name, checks in observations.items():
        rows[name] = evidence(rows.get(name, {}), identity(nodes[name]), checks, now)
    prev.update({'rows': {name: row for name, row in rows.items() if name in nodes}, 'observed_at': now, 'inventory': len(nodes),
                 'last_batch': {'tested': len(batch), 'reachable': sum(map(any, observations.values())),
                                'both_failed': sum(not any(c) for c in observations.values())}})
    atomic_json(STATE, prev)
    return prev, prev['last_batch']


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--limit', type=int, choices=range(1,BATCH+1), default=BATCH)
    ap.add_argument('--report', action='store_true')
    ap.add_argument('--publish', action='store_true')
    ap.add_argument('--bypass-local-cooldown', action='store_true',
                    help='Manually run once before the local scan cooldown expires')
    args = ap.parse_args()
    with STATE.with_suffix('.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        data, report = run_scan(args.limit, bypass_cooldown=args.bypass_local_cooldown)
        if args.report:
            print(json.dumps({'batch': report, 'inventory': data.get('inventory'), 'tagss_probes': 0}, ensure_ascii=False))
        if args.publish:
            from node_health_publish import publish
            publish(projection(data['rows']), args.report)


if __name__ == '__main__':
    try:
        main()
    except (RuntimeError, OSError, ValueError, subprocess.SubprocessError) as exc:
        # Caller exceptions never include URLs, credentials, or proxy definitions.
        raise SystemExit(f'LXY health: {exc}' if isinstance(exc, RuntimeError) else f'LXY health failed: {type(exc).__name__}') from None
