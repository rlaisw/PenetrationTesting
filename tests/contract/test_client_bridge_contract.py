"""Contract: the client bridge's forward list (spec 059, contracts §3a).

The bridge is the fleet's only sanctioned reach into the loopback-only
client services. This pins all THREE forwards — 18800→8800 (windows-mcp),
18888→8888 (officemcp), 18300→3002 (the machine's own Playwright engine,
spec 059) — so a future bridge edit cannot silently drop a lane's port
(the exact class of breakage that would strand every browser-control
turn with an unreachable-engine refusal)."""

from __future__ import annotations

import importlib.util
import sys
from pathlib import Path

_BRIDGE_PATH = (Path(__file__).resolve().parents[2]
                / "services" / "client-bridge" / "bridge.py")
_spec = importlib.util.spec_from_file_location("client_bridge", _BRIDGE_PATH)
bridge = importlib.util.module_from_spec(_spec)
sys.modules["client_bridge"] = bridge
_spec.loader.exec_module(bridge)  # noqa: E402


def test_bridge_forwards_all_three_lanes():
    forwards = {tuple(f) for f in bridge.FORWARDS}
    assert ("0.0.0.0", 18800, "127.0.0.1", 8800) in forwards, (
        "windows-mcp forward missing — the desktop lanes would be stranded")
    assert ("0.0.0.0", 18888, "127.0.0.1", 8888) in forwards, (
        "officemcp forward missing — the office lane would be stranded")
    assert ("0.0.0.0", 18300, "127.0.0.1", 3002) in forwards, (
        "the spec-059 Playwright forward missing — browser-control turns "
        "on engine machines would refuse with engine-unreachable")


def test_bridge_forwards_bind_public_listen_loopback():
    """The security shape: every forward listens on all interfaces (the
    host-scoped firewall rules are the boundary) and targets loopback-only
    services — never a LAN address."""
    for listen_addr, _lport, target_addr, _tport in bridge.FORWARDS:
        assert listen_addr == "0.0.0.0"
        assert target_addr == "127.0.0.1"
