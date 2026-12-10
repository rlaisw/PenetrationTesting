#!/usr/bin/env python3
"""Fleet remote-client health check (operator tool, 2026-12-08).

Per registered remote client (spec-053 registry), checks:
  1. DNS resolution + ICMP ping (host up)
  2. OfficeMCP bridge  :18888 — full MCP session: SSE handshake,
     initialize, tools/list (protocol level, not just TCP)
  3. WindowsMCP bridge :18800 — the same
  4. --deep only: a harmless PowerShell `Write-Output` through the
     WindowsMCP bridge — the only probe that catches CONTROL_UNAVAILABLE
     (desktop locked) and USER_CONTROL deferrals, which tools/list cannot
     (a301-11120 lesson, 2026-12-08). May show an approval prompt on the
     target desktop.

Usage:
  .venv/bin/python scripts/client_health_check.py --client a301-11120
  .venv/bin/python scripts/client_health_check.py --all
  .venv/bin/python scripts/client_health_check.py --all --deep
  .venv/bin/python scripts/client_health_check.py --all --registry <path>

Exit codes: 0 all requested clients healthy; 1 any check failed;
2 lookup/usage error.
"""
from __future__ import annotations

import argparse
import queue
import subprocess
import sys
import threading
import uuid
from pathlib import Path
from urllib.parse import urlparse

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "src"))

from agentic_rag_mcp.remote_clients import load_registry  # noqa: E402

DEFAULT_REGISTRY = "~/.config/agentic-rag-mcp/remote-clients.toml"
CANONICAL = {"office": "127.0.0.1:8888", "windows": "127.0.0.1:8800"}


def _host_of(url: str) -> str:
    return urlparse(url).hostname or ""


def ping(host: str) -> str:
    if not host:
        return "FAIL (no host)"
    result = subprocess.run(["ping", "-c1", "-W2", host],
                            capture_output=True)
    return "UP" if result.returncode == 0 else "no answer"


class McpSseProbe:
    """One legacy-SSE MCP session: handshake, initialize, tools/list."""

    def __init__(self, base_url: str, canonical_host: str,
                 timeout: float = 8.0) -> None:
        # registry bridge URLs end with /sse; this class takes the bare origin
        base = base_url.rstrip("/")
        self.base = base[:-4] if base.endswith("/sse") else base
        self.canonical = canonical_host
        self.timeout = timeout
        self._events: queue.Queue[str] = queue.Queue()

    def _post(self, endpoint: str, payload: dict) -> None:
        httpx.post(f"{self.base}{endpoint}", json=payload,
                   headers={"Host": self.canonical},
                   timeout=self.timeout)

    def tool_count(self) -> tuple[bool, int | None, str]:
        try:
            with httpx.stream(
                "GET", f"{self.base}/sse",
                headers={"Host": self.canonical,
                         "Accept": "text/event-stream"},
                timeout=self.timeout,
            ) as response:
                if response.status_code != 200:
                    return False, None, f"HTTP {response.status_code} on /sse"

                def reader() -> None:
                    try:
                        for line in response.iter_lines():
                            if line.startswith("data:"):
                                self._events.put(line[5:].strip())
                    except Exception:  # noqa: BLE001 — stream ended
                        pass

                thread = threading.Thread(target=reader, daemon=True)
                thread.start()
                try:
                    endpoint = self._events.get(timeout=self.timeout)
                except queue.Empty:
                    return False, None, "no SSE endpoint frame (bridge up, service silent or down)"
                if not endpoint.startswith("/"):
                    return False, None, f"bad endpoint frame {endpoint[:40]}"

                init_id = uuid.uuid4().int % (2 ** 31)
                self._post(endpoint, {
                    "jsonrpc": "2.0", "id": init_id, "method": "initialize",
                    "params": {"protocolVersion": "2025-03-26",
                               "capabilities": {},
                               "clientInfo": {"name": "client-health-check",
                                              "version": "1"}}})
                if not self._await(init_id):
                    return False, None, "initialize not answered"
                self._post(endpoint, {"jsonrpc": "2.0",
                                       "method": "notifications/initialized"})
                list_id = uuid.uuid4().int % (2 ** 31)
                self._post(endpoint, {"jsonrpc": "2.0", "id": list_id,
                                      "method": "tools/list"})
                reply = self._await_json(list_id)
                if reply is None:
                    return False, None, "tools/list not answered"
                tools = (reply.get("result") or {}).get("tools")
                if not isinstance(tools, list):
                    return False, None, f"malformed tools/list: {str(reply)[:60]}"
                return True, len(tools), f"{len(tools)} tools"
        except httpx.ConnectError as exc:
            return False, None, f"connect failed ({str(exc)[:60]})"
        except httpx.HTTPError as exc:
            return False, None, f"{exc.__class__.__name__}: {str(exc)[:60]}"

    def _await_json(self, want_id: int) -> dict | None:
        import json
        raw = self._await(want_id)
        if raw is None:
            return None
        try:
            return json.loads(raw)
        except ValueError:
            return None

    def _await(self, want_id: int) -> str | None:
        import json
        deadline_events = 40
        for _ in range(deadline_events):
            try:
                frame = self._events.get(timeout=self.timeout)
            except queue.Empty:
                return None
            try:
                if json.loads(frame).get("id") == want_id:
                    return frame
            except ValueError:
                continue
        return None


def deep_windows_probe(bridge_url: str) -> tuple[bool, str]:
    """Tool-call level via the sidecar's own client — catches the states
    tools/list cannot. Runs harmless PowerShell on the target desktop."""
    from agentic_rag_mcp.windows_mcp.client import bridge_reset, bridge_target, call_tool

    token = bridge_target(bridge_url)
    try:
        out = __import__("asyncio").run(call_tool(
            "PowerShell",
            {"command": "Write-Output agi-health-check", "timeout": 20},
            "client-health-check", audit=None))
    finally:
        bridge_reset(token)
    if out.get("status") == "ok":
        return True, "PowerShell executed OK"
    reason = str(out.get("reason") or out.get("status"))
    if "CONTROL_UNAVAILABLE" in reason:
        return False, "CONTROL_UNAVAILABLE (desktop locked / no session)"
    if "USER_CONTROL" in reason:
        return False, "USER_CONTROL deferral (approval prompt / user active)"
    if "lane-unavailable" in reason:
        return False, "lane unavailable (service down)"
    return False, reason[:80]


def gateway_registration(client, hermes_config: str = "~/.hermes/config.yaml"
                         ) -> tuple[bool, str]:
    """The spec-057 gateway_write step: the gateway's mcp_servers must carry
    WindowsMCP-<name> and OfficeMCP-<name> (enabled) — missing entries mean
    the agent lane cannot reach the machine even though the bridges work."""
    import yaml
    path = Path(hermes_config).expanduser()
    try:
        servers = (yaml.safe_load(path.read_text()) or {}
                   ).get("mcp_servers") or {}
    except (OSError, yaml.YAMLError) as exc:
        return False, f"cannot read {path}: {exc}"
    missing = [srv for srv in (f"WindowsMCP-{client.name}",
                               f"OfficeMCP-{client.name}")
               if srv not in servers]
    disabled = [srv for srv in (f"WindowsMCP-{client.name}",
                                f"OfficeMCP-{client.name}")
                if srv in servers and servers[srv].get("enabled") is False]
    if missing:
        return False, f"missing from gateway config: {', '.join(missing)}"
    if disabled:
        return False, f"disabled in gateway config: {', '.join(disabled)}"
    return True, "registered + enabled"


def check_client(client, deep: bool, timeout: float) -> list[tuple[str, bool, str]]:
    windows_url = client.bridge_url
    office_url = client.office_bridge_url()
    rows: list[tuple[str, bool, str]] = []

    host = _host_of(windows_url)
    resolved = "resolves" if host else "no hostname"
    rows.append((f"DNS/ping ({resolved})", ping(host) == "UP",
                 ping(host) + f" — {host}"))

    for label, url, canonical in (
        ("bridge→OfficeMCP  :18888", office_url, CANONICAL["office"]),
        ("bridge→WindowsMCP :18800", windows_url, CANONICAL["windows"]),
    ):
        ok, count, detail = McpSseProbe(url, canonical, timeout).tool_count()
        rows.append((label, ok,
                     f"{detail} ({'ok' if ok else 'FAIL'})"))

    ok, detail = gateway_registration(client)
    rows.append(("gateway registration", ok, detail))

    if deep:
        ok, detail = deep_windows_probe(windows_url)
        rows.append(("deep PowerShell", ok, detail))
    return rows


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--client", metavar="NAME",
                       help="registry client name (e.g. a301-11120)")
    group.add_argument("--all", action="store_true",
                       help="check all ENABLED registered clients")
    parser.add_argument("--deep", action="store_true",
                        help="add the PowerShell tool-call probe (may show "
                             "an approval prompt on the target desktop)")
    parser.add_argument("--registry", default=DEFAULT_REGISTRY)
    parser.add_argument("--timeout", type=float, default=8.0)
    args = parser.parse_args()

    registry_path = str(Path(args.registry).expanduser())
    registry = load_registry(registry_path)
    if not registry:
        print(f"registry empty or missing: {registry_path}")
        return 2

    by_name = {c.name.casefold(): (ip, c) for ip, c in registry.items()}
    if args.client:
        match = by_name.get(args.client.casefold())
        if not match:
            print(f"unknown client {args.client!r}. registered: "
                  f"{sorted(c.name for c in registry.values())}")
            return 2
        targets = [match]
    else:
        targets = sorted(
            (ip, c) for ip, c in registry.items() if c.enabled)
        for ip, c in sorted(registry.items()):
            if not c.enabled:
                print(f"{c.name} ({ip}): DISABLED — skipped\n")

    failures = 0
    for ip, client in targets:
        print(f"{client.name} ({ip}) — "
              f"windows={client.bridge_url} office={client.office_bridge_url()}")
        for label, ok, detail in check_client(client, args.deep, args.timeout):
            mark = "OK " if ok else "FAIL"
            print(f"  [{mark}] {label:20s} {detail}")
            failures += 0 if ok else 1
        print()

    print(f"SUMMARY: {len(targets)} client(s) checked, "
          f"{failures} failed check(s)")
    return 0 if failures == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
