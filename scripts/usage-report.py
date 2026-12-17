#!/usr/bin/env python3
"""Временный отчёт: использование контейнера Cloudflare и нарезка записей. Только чтение."""
import json, os, urllib.request, urllib.error

TOKEN = os.environ["CLOUDFLARE_API_TOKEN"]
ACC = os.environ["CLOUDFLARE_ACCOUNT_ID"]
API = "https://api.cloudflare.com/client/v4"


def call(path, body=None):
    req = urllib.request.Request(API + path, data=json.dumps(body).encode() if body is not None else None,
                                 headers={"Authorization": "Bearer " + TOKEN, "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return json.loads(r.read())
    except urllib.error.HTTPError as e:
        return {"http_error": e.code, "body": e.read().decode()[:2000]}


def out(tag, data):
    s = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    print(f"=== {tag} ({len(s)} chars)")
    for i in range(0, len(s), 3000):
        print(s[i:i + 3000])


out("token_verify", call("/user/tokens/verify"))
out("container_apps", call(f"/accounts/{ACC}/containers/applications"))
out("billing_profile", call(f"/accounts/{ACC}/billing/profile"))

Q_DAY = """query($acc:String!,$from:Date!,$to:Date!){viewer{accounts(filter:{accountTag:$acc}){
containersUsageAdaptiveGroups(limit:2000,filter:{date_geq:$from,date_leq:$to},orderBy:[date_ASC]){
dimensions{date applicationId} sum{cpuTimeSec allocatedMemory allocatedDisk txBytes}}}}}"""
out("usage_daily", call("/graphql", {"query": Q_DAY, "variables": {"acc": ACC, "from": "2026-11-13", "to": "2026-12-31"}}))

Q_HOUR = """query($acc:String!,$from:Time!,$to:Time!){viewer{accounts(filter:{accountTag:$acc}){
containersUsageAdaptiveGroups(limit:5000,filter:{datetimeHour_geq:$from,datetimeHour_leq:$to},orderBy:[datetimeHour_ASC]){
dimensions{datetimeHour applicationId} sum{cpuTimeSec allocatedMemory allocatedDisk txBytes}}}}}"""
out("usage_hourly", call("/graphql", {"query": Q_HOUR, "variables": {"acc": ACC, "from": "2026-12-10T00:00:00Z", "to": "2026-12-31T00:00:00Z"}}))

dbs = call(f"/accounts/{ACC}/d1/database?name=montazher")
db = next((d for d in dbs.get("result", []) if d.get("name") == "montazher"), None)
if not db:
    out("d1_list", dbs)
else:
    since = 1794528000000  # 2026-11-13
    for tag, sql in [
        ("own_reciter_surahs", "SELECT reciter_id,surah,status,duration,attempts,bytes,updated_at FROM own_reciter_surahs"),
        ("quran_recordings", "SELECT id,status,duration,attempts,run,bytes,created_at,updated_at FROM quran_recordings"),
        ("jobs", f"SELECT status,duration_sec,created_at,started_at,accepted_at,updated_at,restarts FROM jobs WHERE created_at>={since}"),
    ]:
        r = call(f"/accounts/{ACC}/d1/database/{db['uuid']}/query", {"sql": sql})
        if "result" in r and r.get("success"):
            out(tag, r["result"][0].get("results"))
        else:
            out(tag, r)
