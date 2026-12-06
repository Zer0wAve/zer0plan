import unittest
from node_health import evidence, projection, candidates, select_control_nodes, MIN_GAP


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

    def test_both_controls_fail_closed_without_scanning_third(self):
        import node_health as m
        groups = [{'name': '故障转移', 'proxies': ['LXY-a', 'LXY-a', 'LXY-b', 'LXY-c']}]
        controls = m.select_control_nodes(groups, dict.fromkeys(groups[0]['proxies']))
        self.assertEqual(controls, ['LXY-a', 'LXY-b'])
        with self.assertRaisesRegex(RuntimeError, 'no score updates'):
            m.verify_control(controls, lambda name, both=False: [True, False])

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

    def test_snapshot_has_only_lxy_names_and_no_observations(self):
        rows = {"LXY-a": {"state": "degraded", "id": "secret"}, "TAG-a": {"state": "quarantined"}}
        self.assertEqual(projection(rows), {"LXY-a": "degraded"})


if __name__ == '__main__':
    unittest.main()
