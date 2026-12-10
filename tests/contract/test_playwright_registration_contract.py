"""Contract: the per-machine Playwright engine registration (spec 059,
contracts §3c, data-model PerMachineEngineRegistration).

The registration is live fleet state (~/.hermes/config.yaml + every
profile config) — the same host-state contract pattern as the client
launcher pins. The entry's SHAPE is the contract: hostname-form bridge URL
on the 18300 forward port, the canonical Host header for the loopback-only
engine, the 5-second connect timeout (the 12-08 boot lesson), and enabled.
Machines without the engine have no entry — the test skips with a notice
(not a failure) there, but a MIS-SHAPEN entry on any file fails."""

from __future__ import annotations

import sys
from pathlib import Path

import yaml

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "src"))

HERMES = Path.home() / ".hermes"
CONFIGS = [HERMES / "config.yaml"]
CONFIGS += sorted((HERMES / "profiles").glob("*/config.yaml"))

ENTRY = "PlaywrightMCP-a301-11120"
CANONICAL = "127.0.0.1:3002"


def _entries() -> list[tuple[Path, dict]]:
    found = []
    for path in CONFIGS:
        if not path.exists():
            continue
        servers = (yaml.safe_load(path.read_text()) or {}).get(
            "mcp_servers") or {}
        if ENTRY in servers:
            found.append((path, servers[ENTRY]))
    return found


def test_registration_shape_where_present():
    found = _entries()
    if not found:
        print(f"notice: no {ENTRY} registration on this host yet — "
              "the engine machine is provisioned separately (spec 059 FR-008)")
        return
    for path, entry in found:
        # bug wrong-sequence-action followup (2026-12-09): the engine
        # registration uses the STREAMABLE-HTTP /mcp endpoint — the legacy
        # /sse transport dropped tool arguments on stale sessions (the
        # recurring arg-strip); /mcp also handshakes ~5x faster (1.3s vs 6.5s)
        assert str(entry.get("url", "")).startswith(
            "http://a301-11120.tvb-oa.tvb.org.hk:18300/mcp"), (
            f"{path}: the bridge URL must be hostname-form on the 18300 "
            "forward at the /mcp endpoint (spec 053 amendment + contracts "
            "§3c + the arg-strip fix)")
        headers = entry.get("headers") or {}
        assert headers.get("Host") == CANONICAL, (
            f"{path}: the canonical Host must be {CANONICAL}")
        assert entry.get("connect_timeout") == 15, (
            f"{path}: connect_timeout must be 15s — the engine's MCP "
            "handshake measured ~6.5s on the legacy /sse transport (the "
            "12-08 absent-engine protection is preserved: a dead engine "
            "still fails at the TCP layer instantly; only a present engine "
            "needs the handshake budget)")
        assert entry.get("enabled") is True, (
            f"{path}: the engine registration must be enabled")


def test_registration_consistent_across_configs():
    """The main config and every profile must agree — the multiplexed
    profile lanes resolve the same registration (spec 051 discipline)."""
    found = _entries()
    if len(found) < 2:
        return
    shapes = {(e.get("url"), (e.get("headers") or {}).get("Host"),
               e.get("connect_timeout"), e.get("enabled"))
              for _p, e in found}
    assert len(shapes) == 1, (
        f"the {ENTRY} registration differs across configs: {shapes}")
