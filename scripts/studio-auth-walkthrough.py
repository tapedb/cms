"""Signs in to the studio through TapeDB's built-in auth (example-auth, port
8794: `npm run dev:auth`). A signed-out visit goes to /auth and back; a magic
link from the local inbox signs in; a first-time user creates a workspace and
lands in the studio as its owner, under their own name; a second person added
as a contributor sees the workspace with that role. Exits non-zero when a step
fails.

    python3 scripts/studio-auth-walkthrough.py
"""
import json, os, re, sys, time, urllib.parse, uuid
from playwright.sync_api import sync_playwright

BASE = os.environ.get("CMS_AUTH", "http://localhost:8794")
# Where the studio opens: /cms on the Worker, or a site's own path (CMS_PATH=/studio).
PATH = os.environ.get("CMS_PATH", "/cms")
STUDIO = BASE + PATH
out = os.environ.get("SHOTS", "shots")
os.makedirs(out, exist_ok=True)
checks, logs = {}, []
tag = uuid.uuid4().hex[:8]


def watch(page, who):
    page.on("pageerror", lambda e: logs.append((who, "pageerror", str(e))))
    page.on("console", lambda m: logs.append((who, m.type, m.text)) if m.type == "error" else None)


def magic_link(page, email):
    """Asks for a magic link on the /auth page and follows it from the local inbox."""
    page.wait_for_selector("#login #email")
    page.fill("#email", email)
    page.click("#continue")
    deadline = time.time() + 15
    while time.time() < deadline:
        mails = page.request.get(f"{BASE}/_tapedb/dev/emails").json()["emails"]
        mine = [m for m in mails if email in json.dumps(m)]
        if mine:
            link = re.search(r"https?://[^\s\"]+", json.dumps(mine[-1]).replace("\\u0026", "&").replace("\\/", "/")).group(0)
            page.goto(link)
            return
        time.sleep(0.5)
    raise AssertionError(f"no sign-in email for {email}")


with sync_playwright() as p:
    b = p.chromium.launch(**({"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {}))
    ctx = lambda: b.new_context(viewport={"width": 1440, "height": 900}, color_scheme=os.environ.get("THEME", "light"), device_scale_factor=2)

    # A signed-out visit goes to the app's sign-in page and comes back.
    ada = ctx().new_page()
    watch(ada, "ada")
    ada.goto(STUDIO)
    ada.wait_for_url(re.compile(re.escape("/auth?returnTo=" + urllib.parse.quote(PATH, safe=""))), timeout=15000)
    checks["redirect"] = ada.url
    ada.screenshot(path=f"{out}/a1-tapedb-auth.png")
    magic_link(ada, f"ada-{tag}@example.com")
    ada.wait_for_url(re.compile(re.escape(PATH)), timeout=15000)
    if PATH not in ada.url:
        ada.goto(STUDIO)

    # No workspace yet: create one, land in the studio as its owner.
    ada.wait_for_selector(".signin h1:has-text('Create a workspace')", timeout=15000)
    ada.screenshot(path=f"{out}/a2-create-workspace.png")
    ada.click(".signin button:has-text('New workspace')")
    ada.wait_for_selector(".home .tally-card", timeout=20000)
    checks["role"] = ada.inner_text(".who-role")
    checks["workspace"] = re.search(r"workspace=([0-9a-f-]+)", ada.url).group(1)
    # Her name: none was given at sign-up, so the studio uses her email.
    checks["who"] = ada.inner_text(".who-name")
    ada.click("nav .type:has-text('Author')")
    ada.click(".list header button:has-text('New')")
    ada.wait_for_selector(".document")
    ada.fill(".field[data-field='name'] input", "Grace Hopper")
    ada.wait_for_timeout(1200)
    checks["editedBy"] = ada.inner_text(".doc-meta .edited")
    ada.screenshot(path=f"{out}/a3-studio-signed-in.png")

    # Bea signs in; Ada adds her as a contributor; Bea opens the same workspace.
    bea = ctx().new_page()
    watch(bea, "bea")
    bea.goto(f"{STUDIO}?workspace={checks['workspace']}")
    bea.wait_for_url(re.compile(r"/auth"), timeout=15000)
    magic_link(bea, f"bea-{tag}@example.com")
    bea.wait_for_url(re.compile(re.escape(PATH)), timeout=15000)
    bea.wait_for_selector(".signin h1:has-text('Create a workspace')", timeout=15000)
    bea_id = bea.request.get(f"{BASE}/api/auth/get-session").json()["user"]["id"]
    added = ada.request.post(f"{BASE}/_tapedb/auth/members?workspaceId={checks['workspace']}", data={"userId": bea_id, "role": 2})
    checks["added"] = added.status
    bea.goto(f"{STUDIO}?workspace={checks['workspace']}")
    bea.wait_for_selector(".home .tally-card", timeout=20000)
    checks["beaRole"] = bea.inner_text(".who-role")
    checks["beaPeopleNav"] = bea.locator("nav .type:has-text('People')").count()

    # Ada, the owner, makes Bea an editor on the People page.
    ada.click("nav .type:has-text('People')")
    ada.wait_for_selector(f".people li:has-text('bea-{tag}')")
    ada.click(f".people li:has-text('bea-{tag}') .listbox-trigger")
    ada.click(".popover li:has-text('Editor')")
    ada.wait_for_selector(".notice.ok:has-text('is now Editor')")
    ada.screenshot(path=f"{out}/a5-people.png")
    bea.reload()
    bea.wait_for_selector(".home .tally-card", timeout=20000)
    checks["beaPromoted"] = bea.inner_text(".who-role")
    bea.click("nav .type:has-text('Author')")
    bea.wait_for_selector(".list li")
    checks["beaSees"] = bea.inner_text(".list li .by")
    bea.screenshot(path=f"{out}/a4-contributor.png")

    # Signing out goes back to the sign-in page.
    bea.click(".who button:has-text('Sign out')")
    bea.wait_for_url(re.compile(r"/auth"), timeout=15000)
    checks["signedOut"] = bea.request.get(f"{BASE}/api/auth/get-session").json()
    b.close()

print(json.dumps({**checks, "errors": logs}, indent=1))
assert "/auth?returnTo=" + urllib.parse.quote(PATH, safe="") in checks["redirect"]
assert checks["role"] == "Owner", checks["role"]
assert checks["who"].startswith("ada-"), checks["who"]
assert checks["editedBy"].startswith("Edited by ada-"), checks["editedBy"]
assert checks["added"] == 200, checks["added"]
assert checks["beaRole"] == "Contributor", checks["beaRole"]
assert checks["beaPeopleNav"] == 0
assert checks["beaPromoted"] == "Editor", checks["beaPromoted"]
assert checks["beaSees"].split("\n")[-1].startswith("ada-"), checks["beaSees"]
assert checks["signedOut"] is None
assert not [l for l in logs if l[1] in ("pageerror", "error")], logs
print("studio auth walkthrough: ok")
