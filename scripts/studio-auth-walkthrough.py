"""Signs in to the studio through TapeDB's built-in auth (example-auth, port
8794: `npm run dev:auth`). A signed-out visit goes to /auth and back; a magic
link from the local inbox signs in; a first-time user creates a workspace and
lands in the studio as its owner, under their own name; she invites a second
person by email as a contributor, someone signed in with another address is
refused that invite, and the invitee opens the emailed link and lands in the
workspace with that role. Exits non-zero when a step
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
        mine = [m for m in mails if m.get("to") == email and "invited" not in m.get("subject", "")]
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

    # Ada invites Bea by email, as a contributor, from the People page.
    def inbox_link(page, email):
        deadline = time.time() + 15
        while time.time() < deadline:
            mails = [m for m in page.request.get(f"{BASE}/_tapedb/dev/emails").json()["emails"] if m["to"] == email and "invited" in m["subject"]]
            if mails:
                return re.search(r"https?://\S+", mails[-1]["text"]).group(0)
            time.sleep(0.5)
        raise AssertionError(f"no invite email for {email}")

    bea_email = f"bea-{tag}@example.com"
    ada.click("nav .type:has-text('People')")
    ada.wait_for_selector(".people .panel:has-text('Invite someone')")
    ada.fill(".add-member input", bea_email)
    ada.click(".add-member .listbox-trigger >> nth=0")
    ada.click(".popover li:has-text('Contributor')")
    ada.click(".add-member button[type=submit]")
    ada.wait_for_selector(".invite-made")
    checks["inviteNotice"] = ada.inner_text(".invite-made")
    link = ada.input_value(".invite-made input")
    checks["pending"] = ada.inner_text(".people .panel:has-text('Pending invites')")
    ada.screenshot(path=f"{out}/a5-invite.png")
    checks["emailedLink"] = inbox_link(ada, bea_email) == link

    # Cy, signed in with another address, opens Bea's link: refused, with the reason.
    cy = ctx().new_page()
    watch(cy, "cy")
    cy.goto(link)
    cy.wait_for_url(re.compile(r"/auth"), timeout=15000)
    magic_link(cy, f"cy-{tag}@example.com")
    cy.wait_for_selector(".signin .notice.error", timeout=20000)
    checks["cyRefused"] = cy.inner_text(".signin .notice.error")
    checks["cyUrl"] = cy.url
    cy.screenshot(path=f"{out}/a6-invite-other-address.png")
    # Signing out keeps the invite on the way back, for the address it was sent to.
    cy.click(".signin button.sign-out")
    cy.wait_for_url(re.compile(r"/auth\?returnTo="), timeout=15000)
    checks["cySignOut"] = urllib.parse.unquote(cy.url)
    checks["cySession"] = cy.request.get(f"{BASE}/api/auth/get-session").json()

    # Bea opens the link from her inbox, signs in, and is in the workspace as a contributor.
    bea = ctx().new_page()
    watch(bea, "bea")
    bea.goto(link)
    bea.wait_for_url(re.compile(r"/auth"), timeout=15000)
    magic_link(bea, bea_email)
    bea.wait_for_selector(".home .tally-card", timeout=20000)
    checks["beaRole"] = bea.inner_text(".who-role")
    checks["beaUrl"] = bea.url
    checks["beaPeopleNav"] = bea.locator("nav .type:has-text('People')").count()

    # The invite is used: no longer pending, and the link does nothing a second time.
    ada.reload()
    ada.wait_for_selector("nav .type:has-text('People')", timeout=20000)
    ada.click("nav .type:has-text('People')")
    ada.wait_for_selector(f".people li:has-text('{bea_email}')")
    checks["pendingAfter"] = ada.inner_text(".people .panel:has-text('Pending invites')")
    checks["reuse"] = bea.request.post(f"{BASE}/_tapedb/auth/invites/accept", data={"token": urllib.parse.parse_qs(urllib.parse.urlparse(link).query)["invite"][0]}).status

    # A link-only invite can be withdrawn.
    ada.click(".add-member button[type=submit]")
    ada.wait_for_selector(".invite-made:has-text('Send this link')")
    ada.click(".people .panel:has-text('Pending invites') li:has-text('Anyone with the link') button:has-text('Withdraw')")
    ada.wait_for_selector(".notice.ok:has-text('withdrawn')")
    checks["pendingWithdrawn"] = ada.inner_text(".people .panel:has-text('Pending invites')")
    checks["madeAfterWithdraw"] = ada.locator(".invite-made").count()

    # Ada, the owner, makes Bea an editor on the People page.
    ada.click("nav .type:has-text('People')")
    ada.click(f".people li:has-text('{bea_email}') .listbox-trigger")
    ada.click(".popover li:has-text('Editor')")
    ada.wait_for_selector(".notice.ok:has-text('is now Editor')")
    ada.screenshot(path=f"{out}/a7-people.png")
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
assert checks["inviteNotice"].startswith(f"Emailed to bea-{tag}@example.com"), checks["inviteNotice"]
assert f"bea-{tag}@example.com" in checks["pending"] and "Contributor" in checks["pending"], checks["pending"]
assert checks["emailedLink"], "the emailed link is not the link shown"
assert "another email address" in checks["cyRefused"], checks["cyRefused"]
assert "invite=" not in checks["cyUrl"], checks["cyUrl"]
token = urllib.parse.parse_qs(urllib.parse.urlparse(link).query)["invite"][0]
assert checks["cySignOut"].endswith(f"/auth?returnTo={PATH}?invite={token}"), checks["cySignOut"]
assert checks["cySession"] is None, checks["cySession"]
assert checks["beaRole"] == "Contributor", checks["beaRole"]
assert "invite=" not in checks["beaUrl"] and "workspace=" in checks["beaUrl"], checks["beaUrl"]
assert "No pending invites" in checks["pendingAfter"], checks["pendingAfter"]
assert checks["reuse"] == 410, checks["reuse"]
assert "No pending invites" in checks["pendingWithdrawn"], checks["pendingWithdrawn"]
assert checks["madeAfterWithdraw"] == 0, "the withdrawn link is still on screen"
assert checks["beaPeopleNav"] == 0
assert checks["beaPromoted"] == "Editor", checks["beaPromoted"]
assert checks["beaSees"].split("\n")[-1].startswith("ada-"), checks["beaSees"]
assert checks["signedOut"] is None
# The browser logs the refused accept for Cy's other address; that refusal is the point.
expected = ("cy", "error", "Failed to load resource: the server responded with a status of 403 (Forbidden)")
assert logs.count(expected) == 1, logs
assert not [l for l in logs if l[1] in ("pageerror", "error") and tuple(l) != expected], logs
print("studio auth walkthrough: ok")
