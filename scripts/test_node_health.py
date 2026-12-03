import unittest
from node_health import evidence, projection, candidates, MIN_GAP


class PolicyTests(unittest.TestCase):
    def test_tagss_and_chained_nodes_never_selected(self):
        names = [{"name": n} for n in ("TAG-example", "LXY-b", "LXY-a", "其他")]
        names.append({"name": "LXY-chain", "dialer-proxy": "TAG-example"})
        self.assertEqual(list(candidates(names)), ["LXY-a", "LXY-b"])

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
