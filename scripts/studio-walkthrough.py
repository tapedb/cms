"""Drives the studio in Chrome against `npm run dev` (port 8793): two editors
and a reader. Needs Python Playwright (pip install playwright). Screenshots go
to $SHOTS (default ./shots). Exits non-zero when a step fails.

    python3 scripts/studio-walkthrough.py
"""
import sys, time, json
from playwright.sync_api import sync_playwright
import os
BASE = os.environ.get("CMS_STUDIO", "http://localhost:8793/cms")
import uuid
WS = str(uuid.uuid4())
out = os.environ.get("SHOTS", "shots")
os.makedirs(out, exist_ok=True)
logs = []

def signin(page, name, role="3"):
    page.goto(f"{BASE}?workspace={WS}")
    page.fill(".signin input", name)
    page.select_option(".signin select", role)
    page.click(".signin button.primary")
    page.wait_for_selector(".studio")

with sync_playwright() as p:
    b = p.chromium.launch(**({"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {}))
    alex = b.new_context(viewport={"width": 1360, "height": 860}).new_page()
    alex.on("console", lambda m: logs.append(("alex", m.type, m.text)) if m.type in ("error", "warning") else None)
    alex.on("pageerror", lambda e: logs.append(("alex", "pageerror", str(e))))
    def onresp(r):
        if r.status >= 400:
            try: body = r.text()[:300]
            except Exception: body = "?"
            logs.append(("alex", r.status, r.request.method, r.url[-40:], (r.request.post_data or "")[:400], body))
    alex.on("response", onresp)
    signin(alex, "alex")
    alex.screenshot(path=f"{out}/01-empty.png")

    # Author: create, name, bio, publish
    alex.click("nav .type:has-text('author')")
    alex.click(".list header button")
    alex.wait_for_selector(".document")
    alex.fill(".field:has(.field-label:has-text('name')) input", "Ada Lovelace")
    ed = alex.locator(".field:has(.field-label:has-text('bio')) .ProseMirror")
    ed.click(); alex.keyboard.type("Wrote the first program.")
    alex.click("h1")  # blur
    alex.wait_for_timeout(1500)
    alex.click(".actions button.primary:has-text('Publish')")
    alex.wait_for_selector(".doc-header .state:has-text('Published') .rev:has-text('r1')", timeout=10000)

    # Post: create, fields, slug from title, body, author, publish
    alex.click("nav .type:has-text('post')")
    alex.click(".list header button")
    alex.wait_for_selector(".document")
    alex.fill(".field:has(.field-label:has-text('title')) input", "Hello, World")
    alex.wait_for_timeout(900)
    alex.click(".field:has(.field-label:has-text('slug')) button:has-text('From title')")
    body = alex.locator(".field:has(.field-label:has-text('body')) .ProseMirror")
    body.click(); alex.keyboard.type("First post from the studio.")
    alex.wait_for_timeout(500)
    alex.screenshot(path=f"{out}/02-editing-locked-by-alex.png")
    # Bea opens the same post while Alex holds the body lock
    url = alex.url
    bea = b.new_context(viewport={"width": 1360, "height": 860}).new_page()
    bea.on("pageerror", lambda e: logs.append(("bea", "pageerror", str(e))))
    signin(bea, "bea")
    bea.goto(url)
    bea.wait_for_selector(".lock-note", timeout=10000)
    note = bea.inner_text(".lock-note")
    bea.screenshot(path=f"{out}/03-bea-sees-lock.png")
    alex.click("h1"); alex.wait_for_timeout(1500)  # blur: save + unlock
    bea.wait_for_selector(".lock-note", state="detached", timeout=10000)
    bea_body = bea.inner_text(".field:has(.field-label:has-text('body')) .ProseMirror")
    alex.select_option(".field:has(.field-label:has-text('author')) select", label="Ada Lovelace")
    alex.wait_for_timeout(1200)
    problems_before = alex.locator(".notice.todo").count()
    alex.click(".actions button.primary:has-text('Publish')")
    alex.wait_for_selector(".doc-header .state:has-text('Published') .rev:has-text('r1')", timeout=10000)
    alex.screenshot(path=f"{out}/04-published.png")
    # Bea sees it published, edits title -> "Changes" badge; history
    bea.wait_for_selector(".doc-header .state:has-text('Published') .rev:has-text('r1')", timeout=10000)
    bea.click(".actions button:has-text('Edit')")
    bea.wait_for_selector(".field:has(.field-label:has-text('title')) input:not([disabled])")
    bea.fill(".field:has(.field-label:has-text('title')) input", "Hello, World (edited)")
    bea.wait_for_timeout(1200)
    alex.wait_for_selector(".list li:has-text('Hello, World (edited)') .dot.changes", timeout=10000)
    bea.wait_for_selector(".field.changed .mark", timeout=10000)
    changed_fields = bea.locator(".field.changed").count()
    bea.click(".actions button:has-text('History')")
    bea.wait_for_selector(".history li")
    bea.screenshot(path=f"{out}/05-bea-changes-history.png")
    list_text = alex.inner_text(".list")

    # A reader sees no drafts and cannot edit
    rita = b.new_context(viewport={"width": 1360, "height": 860}).new_page()
    rita.on("pageerror", lambda e: logs.append(("rita", "pageerror", str(e))))
    signin(rita, "rita", "1")
    rita.goto(url)
    rita.wait_for_selector(".document")
    rita_actions = rita.inner_text(".actions")
    rita.screenshot(path=f"{out}/06-reader.png")
    result = {"lockNote": note, "beaBodyAfterUnlock": bea_body, "problemsBeforePublish": problems_before, "list": list_text, "readerActions": rita_actions, "changedFields": changed_fields, "errors": logs}
    print(json.dumps(result, indent=1))
    b.close()
    assert "Alex is editing" in note, note
    assert "First post from the studio." in bea_body, bea_body
    assert problems_before == 0
    assert "Hello, World (edited)" in list_text and "r1" in list_text, list_text
    assert rita_actions.strip() == "", rita_actions
    assert changed_fields == 1, changed_fields
    assert not [l for l in logs if "pageerror" in l or (len(l) > 1 and isinstance(l[1], int))], logs
    print("studio walkthrough: ok")
