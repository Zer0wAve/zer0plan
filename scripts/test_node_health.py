import unittest
from node_health import (evidence, projection, candidates, select_control_nodes, MIN_GAP,
                         classify, ProbeBlocked)


class ProbeClassificationTests(unittest.TestCase):
    def test_rate_limit_aborts_whole_scan(self):
        for status, tunnel in ((429, 200), (204, 429)):
            with self.assertRaisesRegex(RuntimeError, 'scan aborted'):
                classify(status, tunnel, 204)

    def test_blocked_egress_is_one_node_failure_not_a_scan_abort(self):
        for status, tunnel, expected in ((403, 200, 204), (451, 200, 204), (204, 403, 204)):
            with self.assertRaises(ProbeBlocked):
                classify(status, tunnel, expected)

    def test_control_recheck_only_when_every_node_failed(self):
        from node_health import needs_control_recheck
        self.assertTrue(needs_control_recheck({'a': [False, False], 'b': [False]}))
        self.assertFalse(needs_control_recheck({'a': [False, False], 'b': [True]}))
        self.assertFalse(needs_control_recheck({'a': [False, True]}))
        self.assertFalse(needs_control_recheck({}))

    def test_expected_and_no_response_statuses(self):
        self.assertTrue(classify(204, 200, 204))
        self.assertTrue(classify(200, 200, 200))
        self.assertFalse(classify(0, 200, 204))


class PolicyTests(unittest.TestCase):
    def test_tagss_and_chained_nodes_never_selected(self):
        names = [{"name": n} for n in ("TAG-example", "LXY-b", "LXY-a", "其他")]
        names.append({"name": "LXY-chain", "dialer-proxy": "TAG-example"})
        self.assertEqual(list(candidates(names)), ["LXY-a", "LXY-b"])

    def test_control_uses_first_concrete_lxy_node_without_discord_group(self):
        nodes = candidates([{'name': 'LXY-b'}, {'name': 'LXY-a'}, {'name': 'TAG-hk'}])
        groups = [{'name': '故障转移', 'proxies': ['TAG-hk', '香港节点', 'LXY-b', 'LXY-a']}]
        self.assertEqual(select_control_nodes(groups, nodes), ['LXY-b', 'LXY-a'])
        self.assertEqual(select_control_nodes([], nodes), [])

    def test_control_uses_second_ranked_lxy_if_first_fails(self):
        import node_health as m
        groups = [{'name': '故障转移', 'proxies': ['TAG-a', 'LXY-a', 'LXY-b', 'LXY-c']}]
        nodes = {n: {} for n in groups[0]['proxies'][1:]}
        attempts = []
        def measure(name, both=False):
            attempts.append((name, both))
            return [True, name == 'LXY-b']
        self.assertEqual(m.verify_control(m.select_control_nodes(groups, nodes), measure), 'LXY-b')
        self.assertEqual(attempts, [('LXY-a', True), ('LXY-b', True)])

    def test_control_skips_quarantined_pool_head(self):
        nodes = candidates([{'name': 'LXY-a'}, {'name': 'LXY-b'}, {'name': 'LXY-c'}])
        groups = [{'name': '故障转移', 'proxies': ['LXY-a', 'LXY-b', 'LXY-c']}]
        rows = {'LXY-a': {'state': 'quarantined'}, 'LXY-b': {'state': 'healthy'}}
        self.assertEqual(select_control_nodes(groups, nodes, rows), ['LXY-b', 'LXY-c'])

    def test_controls_stay_bounded_and_fail_closed(self):
        import node_health as m
        groups = [{'name': '故障转移', 'proxies': ['LXY-a', 'LXY-a', *[f'LXY-x{i}' for i in range(12)]]}]
        controls = m.select_control_nodes(groups, dict.fromkeys(groups[0]['proxies']))
        self.assertEqual(controls[:2], ['LXY-a', 'LXY-x0'])
        self.assertEqual(len(controls), m.CONTROL_CANDIDATES)
        attempted = []
        def measure(name, both=False):
            attempted.append(name)
            return [True, False]
        with self.assertRaisesRegex(RuntimeError, 'no score updates'):
            m.verify_control(controls, measure)
        self.assertEqual(attempted, controls)

    def test_quarantine_and_recovery_need_two_separate_visits(self):
        row = evidence({}, "first", [False, False], 100)
        self.assertEqual(row["state"], "degraded")
        self.assertEqual(evidence(row, "first", [False, False], 101), row)
        row = evidence(row, "first", [False, False], 100 + MIN_GAP)
        self.assertEqual(row["state"], "quarantined")
        row = evidence(row, "first", [True], row["at"] + MIN_GAP)
        self.assertEqual(row["state"], "quarantined")
        row = evidence(row, "first", [True], row["at"] + MIN_GAP)
        self.assertEqual(row["state"], "healthy")
        self.assertEqual(evidence(row, "changed", [False, True], row["at"] + MIN_GAP)["state"], "degraded")

    def test_manual_override_records_one_real_attempt_and_preserves_evidence_gap(self):
        import json
        from pathlib import Path
        from tempfile import TemporaryDirectory
        from unittest.mock import patch
        import node_health as m
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            state = root / 'state.json'
            nodes = [{'name': f'LXY-{i}'} for i in range(6)]
            now = 100_000
            old = m.evidence({}, m.identity(nodes[1]), [False, False], now - 60)
            state.write_text(json.dumps({'attempted_at': now - 60, 'rows': {'LXY-1': old}}))
            (root / 'config.yaml').write_text(json.dumps({'proxies': nodes, 'dns': {},
                'proxy-groups': [{'name': '故障转移', 'proxies': ['LXY-0', 'LXY-1']}]}))
            def sample(_, batch, controls, dns, debit):
                debit()
                return {name: [False, False] for name in batch}
            with patch.multiple(m, STATE=state, MIHOMO=root), patch.object(m.time, 'time', return_value=now), patch.object(m, 'sample', side_effect=sample) as probe:
                self.assertIsNone(m.run_scan(3)[1])
                data, report = m.run_scan(3, bypass_cooldown=True)
                self.assertEqual(report['tested'], 3)
                self.assertEqual(data['rows']['LXY-1'], old)
                self.assertEqual(json.loads(state.read_text())['attempted_at'], now)
                self.assertIsNone(m.run_scan(3)[1])
                self.assertEqual(probe.call_count, 1)

    def test_snapshot_has_only_lxy_names_and_no_observations(self):
        rows = {"LXY-a": {"state": "degraded", "id": "secret"}, "TAG-a": {"state": "quarantined"}}
        self.assertEqual(projection(rows), {"LXY-a": "degraded"})


if __name__ == '__main__':
    unittest.main()
