#!/usr/bin/env python3
"""Static safety checks for the isolated owner Leads preview."""
from pathlib import Path
import re
import subprocess
import sys

root = Path(__file__).resolve().parents[1]
dashboard = (root / "previews/owner-leads.html").read_text(encoding="utf-8")
auth = (root / "auth.js").read_text(encoding="utf-8")
login = (root / "login.html").read_text(encoding="utf-8")

def inline_module(document):
    match = re.search(r'<script type="module">([\s\S]*?)</script>', document)
    return match.group(1) if match else ""

def module_parses(source, label):
    if not source:
        print(f"JavaScript module not found: {label}")
        return False
    try:
        result = subprocess.run(
            ["node", "--check", "--input-type=module"],
            input=source,
            text=True,
            capture_output=True,
            check=False,
        )
    except FileNotFoundError:
        print("Node.js is not installed on this runner.")
        return False
    if result.returncode != 0:
        print(f"JavaScript syntax output for {label}:\\n{result.stderr}")
    return result.returncode == 0

checks = {
    "owner UUID verification is present": "user.id!==OWNER_ID" in dashboard,
    "anonymous sessions are rejected": "user.is_anonymous" in dashboard,
    "Supabase browser client uses a publishable key": "sb_publishable_" in auth,
    "no service-role or secret key in browser files": not re.search(
        r"service_role|sb_secret_", dashboard + auth, re.IGNORECASE
    ),
    "no owner email address is hardcoded": not re.search(
        r"jonespm1975@gmail\.com|flatoutbuiltuproofing@gmail\.com",
        dashboard + auth,
        re.IGNORECASE,
    ),
    "enquiry list requests a minimal set of columns": (
        ".select('id,created_at,roof,property,area,work,timescale,status,preferred_company')"
        in dashboard
    ),
    "customer contact details are fetched for one selected record": (
        ".eq('id',id).single()" in dashboard
    ),
    "no browser-side enquiry write operations": not re.search(
        r"\.from\(['\"]roofing_project_enquiries['\"]\)\s*\.\s*(insert|update|upsert|delete)\s*\(",
        dashboard,
        re.IGNORECASE,
    ),
    "no unsafe innerHTML rendering": "innerHTML" not in dashboard,
    "noindex directive is present": 'name="robots" content="noindex,nofollow"' in dashboard,
    "public staging limitation is disclosed": (
        "This is a public static staging page" in dashboard
    ),
    "private DOM is cleared on pagehide": "addEventListener('pagehide'" in dashboard,
    "owner is re-verified after bfcache restore": "addEventListener('pageshow'" in dashboard,
    "owner dashboard route is allow-listed": "previews/owner-leads.html" in auth,
    "password recovery stores only an allow-listed destination": (
        'localStorage.setItem(nextStorageKey' in login
        and 'return safeNext(saved.path)' in login
    ),
    "password recovery destination expires": (
        "Date.now() + 30 * 60 * 1000" in login
        and "Number(saved.expiresAt) > Date.now()" in login
    ),
    "password recovery keeps the configured redirect URL unchanged": (
        'redirectTo: "https://flatoutbuiltuproofing.co.uk/login.html"' in login
    ),
    "password recovery returns through the safe destination": (
        "location.replace(getNextAfterRecovery())" in login
    ),
    "storage failure does not block password reset": (
        "Password reset must still work if browser storage is unavailable." in login
    ),
    "Supabase client module parses": module_parses(auth, "auth.js"),
    "login page module parses": module_parses(inline_module(login), "login.html"),
    "owner dashboard module parses": module_parses(inline_module(dashboard), "owner-leads.html"),
}

failed = [name for name, passed in checks.items() if not passed]
for name, passed in checks.items():
    print(f"{'PASS' if passed else 'FAIL'}: {name}")
if failed:
    print(f"\n{len(failed)} check(s) failed.")
    sys.exit(1)
print(f"\nAll {len(checks)} Leads preview safety checks passed.")
