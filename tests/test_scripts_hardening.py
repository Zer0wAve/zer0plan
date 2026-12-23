"""Offline regression tests for script hardening in substore-override."""
from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path

import pytest

SCRIPTS_DIR = Path(__file__).resolve().parents[1] / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import backup_rulesets  # noqa: E402
import node_health  # noqa: E402
import node_health_publish  # noqa: E402


class _FakeProc:
    def poll(self):
        return None

    def terminate(self):
        return None

    def wait(self, timeout=None):
        return 0

    def kill(self):
        return None


class _FakeHTTPResp:
    def __init__(self, payload: bytes):
        self._payload = payload

    def read(self) -> bytes:
        return self._payload

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        return False


class _FakeControllerOpener:
    def __init__(self, *, selected_override: str | None = None):
        self.selected = None
        self.selected_override = selected_override

    def open(self, req, timeout=2):
        url = req.full_url
        if url.endswith("/version"):
            return _FakeHTTPResp(b'{"version":"test"}')
        if url.endswith("/proxies/NODE-HEALTH"):
            if req.data is not None:
                self.selected = json.loads(req.data.decode("utf-8"))["name"]
                return _FakeHTTPResp(b"")
            now = self.selected_override if self.selected_override is not None else self.selected
            return _FakeHTTPResp(json.dumps({"now": now}).encode("utf-8"))
        raise AssertionError(f"unexpected controller request: {url}")


@pytest.mark.parametrize("bad_stdout", ["", "   ", "204", "204 200"])
def test_node_health_sample_rejects_malformed_curl_stdout(tmp_path: Path, monkeypatch, bad_stdout: str):
    nodes = {"LXY-a": {"name": "LXY-a"}, "LXY-b": {"name": "LXY-b"}}
    opener = _FakeControllerOpener()
    completed = subprocess.CompletedProcess(["curl"], returncode=56, stdout=bad_stdout, stderr="")

    monkeypatch.setattr(node_health, "SCRATCH", tmp_path)
    monkeypatch.setattr(node_health.subprocess, "Popen", lambda *a, **k: _FakeProc())
    monkeypatch.setattr(node_health.subprocess, "run", lambda *a, **k: completed)
    monkeypatch.setattr(node_health.urllib.request, "build_opener", lambda *a, **k: opener)
    monkeypatch.setattr(node_health.time, "sleep", lambda _s: None)

    with pytest.raises(RuntimeError, match="curl probe malformed stdout"):
        node_health.sample(nodes, ["LXY-b"], ["LXY-a"], {})


def test_node_health_sample_rejects_proxy_selection_mismatch(tmp_path: Path, monkeypatch):
    nodes = {"LXY-a": {"name": "LXY-a"}, "LXY-b": {"name": "LXY-b"}}
    opener = _FakeControllerOpener(selected_override="LXY-wrong")

    monkeypatch.setattr(node_health, "SCRATCH", tmp_path)
    monkeypatch.setattr(node_health.subprocess, "Popen", lambda *a, **k: _FakeProc())
    monkeypatch.setattr(node_health.urllib.request, "build_opener", lambda *a, **k: opener)
    monkeypatch.setattr(node_health.time, "sleep", lambda _s: None)

    with pytest.raises(RuntimeError, match="failed to select proxy LXY-a"):
        node_health.sample(nodes, ["LXY-b"], ["LXY-a"], {})


def _valid_config():
    good = "LXY-🇯🇵日本高速02|BGP|CUCM"
    return {
        "proxies": [{"name": "TAG-one"}, {"name": good}, {"name": "LXY-bad"}],
        "proxy-groups": [
            {"name": "LXY待复测", "proxies": ["LXY-bad"]},
            {"name": "Video", "proxies": [good]},
            {"name": "Telegram", "proxies": [good]},
            {"name": "Google故障转移", "proxies": ["TAG-one", good]},
            {"name": "AI故障转移", "proxies": ["TAG-one", good]},
        ],
        "rules": ["DOMAIN-SUFFIX,gstatic.com,谷歌服务"],
    }


def test_validate_accepts_valid_config():
    node_health_publish.validate(_valid_config(), {"LXY-bad": "quarantined"})


def test_validate_raises_value_error_for_all_invalid_invariants():
    # 1. Unknown or non-LXY proxy in LXY待复测
    cfg = _valid_config()
    cfg["proxy-groups"][0]["proxies"] = ["TAG-one"]
    with pytest.raises(ValueError, match="LXY待复测"):
        node_health_publish.validate(cfg, {})

    # 2. Quarantined proxy missing from LXY待复测
    cfg = _valid_config()
    cfg["proxy-groups"][0]["proxies"] = []
    with pytest.raises(ValueError, match="missing from LXY待复测"):
        node_health_publish.validate(cfg, {"LXY-bad": "quarantined"})

    # 3. Quarantined proxy leaked into another group
    cfg = _valid_config()
    cfg["proxy-groups"][1]["proxies"].append("LXY-bad")
    with pytest.raises(ValueError, match="leaked into Video"):
        node_health_publish.validate(cfg, {"LXY-bad": "quarantined"})

    # 4. Non-LXY proxy in Video / Telegram
    cfg = _valid_config()
    cfg["proxy-groups"][2]["proxies"] = ["TAG-one"]
    with pytest.raises(ValueError, match="group Telegram"):
        node_health_publish.validate(cfg, {"LXY-bad": "quarantined"})

    # 5. Disallowed proxy in Google故障转移 / AI故障转移
    cfg = _valid_config()
    cfg["proxy-groups"][3]["proxies"] = ["LXY-bad"]
    with pytest.raises(ValueError, match="Google故障转移"):
        node_health_publish.validate(cfg, {})

    # 6. Dynamic proxy inclusion in AI故障转移
    cfg = _valid_config()
    cfg["proxy-groups"][4]["include-all"] = True
    with pytest.raises(ValueError, match="dynamic proxy inclusion"):
        node_health_publish.validate(cfg, {"LXY-bad": "quarantined"})

    # 7. Disabled outlet present in proxies
    cfg = _valid_config()
    cfg["proxies"].append({"name": "LXY-🇸🇬新加坡专线01|BGP|流媒体"})
    with pytest.raises(ValueError, match="disabled outlet"):
        node_health_publish.validate(cfg, {"LXY-bad": "quarantined"})

    # 8. Missing gstatic.com rule
    cfg = _valid_config()
    cfg["rules"] = []
    with pytest.raises(ValueError, match="gstatic.com"):
        node_health_publish.validate(cfg, {"LXY-bad": "quarantined"})


def test_validate_still_enforced_under_python_optimized_mode():
    script = (
        f"import sys; sys.path.insert(0, {str(SCRIPTS_DIR)!r}); "
        "import node_health_publish as p; "
        "good = 'LXY-🇯🇵日本高速02|BGP|CUCM'; "
        "cfg = {'proxies': [{'name': good}], "
        "'proxy-groups': [{'name': k, 'proxies': [good]} for k in ('Video', 'Telegram', 'Google故障转移', 'AI故障转移')], "
        "'rules': []}; "
        "p.validate(cfg, {})"
    )
    proc = subprocess.run([sys.executable, "-O", "-c", script], capture_output=True, text=True, timeout=15)
    assert proc.returncode != 0
    assert "ValueError" in proc.stderr


def test_backup_rulesets_writes_atomically_on_valid_payload(tmp_path: Path, monkeypatch):
    target = tmp_path / "Sample.list"
    target.write_bytes(b"DOMAIN,old.example.com\n")
    new_payload = b"DOMAIN,new.example.com\n"
    replace_calls: list[tuple[str, str]] = []
    real_replace = os.replace

    def spy_replace(src, dst):
        replace_calls.append((str(src), str(dst)))
        return real_replace(src, dst)

    monkeypatch.setattr(backup_rulesets, "BACKUP_DIR", str(tmp_path))
    monkeypatch.setattr(backup_rulesets, "RULESETS", [("Sample", "https://example.invalid/sample.list", "Sample.list")])
    monkeypatch.setattr(backup_rulesets.urllib.request, "urlopen", lambda req, timeout=30: _FakeHTTPResp(new_payload))
    monkeypatch.setattr(backup_rulesets.os, "replace", spy_replace)

    backup_rulesets.main()

    assert target.read_bytes() == new_payload
    assert not (tmp_path / "Sample.list.tmp").exists()
    assert replace_calls == [(str(tmp_path / "Sample.list.tmp"), str(target))]


@pytest.mark.parametrize(
    "bad_payload",
    [
        b"",
        b"   \n\t  ",
        b"<!DOCTYPE html><html><body>502 Bad Gateway</body></html>",
        b"\n  <html><head><title>Error</title></head></html>",
    ],
)
def test_backup_rulesets_rejects_empty_and_html_without_overwriting(tmp_path: Path, monkeypatch, bad_payload: bytes):
    target = tmp_path / "Sample.list"
    original = b"DOMAIN,keep-me.example.com\n"
    target.write_bytes(original)

    monkeypatch.setattr(backup_rulesets, "BACKUP_DIR", str(tmp_path))
    monkeypatch.setattr(backup_rulesets, "RULESETS", [("Sample", "https://example.invalid/sample.list", "Sample.list")])
    monkeypatch.setattr(backup_rulesets.urllib.request, "urlopen", lambda req, timeout=30: _FakeHTTPResp(bad_payload))

    with pytest.raises(SystemExit) as exc_info:
        backup_rulesets.main()

    assert exc_info.value.code == 1
    assert target.read_bytes() == original
    assert not (tmp_path / "Sample.list.tmp").exists()
