#!/usr/bin/env bash
set -euo pipefail
SCOPE_FILE="${1:?usage: apply-egress.sh <scope.json>}"
BRIDGE="${EGRESS_BRIDGE:-pt-assess}"
LLM_HOST="${LLM_HOST:-}"

IPS="$(python3 - "$SCOPE_FILE" <<'PY'
import json,sys,ipaddress,socket
doc=json.load(open(sys.argv[1]))
targets=doc.get("targets",doc.get("scope",{}).get("targets",[]))
out=[]
for target in targets:
    if target.startswith("*."):
        sys.exit("wildcard targets are not allowed for egress")
    try:
        out.append(str(ipaddress.ip_network(target, strict=False)) if "/" in target else str(ipaddress.ip_address(target)))
        continue
    except ValueError:
        pass
    try:
        for info in socket.getaddrinfo(target, None, socket.AF_INET):
            out.append(info[4][0])
    except socket.gaierror:
        pass
print(" ".join(sorted(set(out))))
PY
)"
if [ -z "$IPS" ]; then
  echo "no IP/CIDR targets in $SCOPE_FILE" >&2
  exit 1
fi
LLM_IPS=""
if [ -n "$LLM_HOST" ]; then
  LLM_IPS="$(getent ahostsv4 "$LLM_HOST" | awk '{print $1}' | sort -u | tr '\n' ' ')"
fi

nft add table inet filter 2>/dev/null || true
nft 'add chain inet filter pt_egress { type filter hook output priority 0; }' 2>/dev/null || true
nft flush chain inet filter pt_egress
nft add rule inet filter pt_egress iifname "$BRIDGE" ip daddr "{ $IPS }" accept
if [ -n "$LLM_IPS" ]; then
  nft add rule inet filter pt_egress iifname "$BRIDGE" ip daddr "{ $LLM_IPS }" accept
fi
nft add rule inet filter pt_egress iifname "$BRIDGE" reject
echo "egress rules applied on $BRIDGE"
