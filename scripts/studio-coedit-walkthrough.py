"""Two editors type into the same collaborative field at the same time (the
example's author bio); both end with the same merged text, it is saved, and a
third person opening the document later sees it. Runs against `npm run dev`.

    python3 scripts/studio-coedit-walkthrough.py
"""
import json, os, uuid
from itertools import zip_longest
from playwright.sync_api import sync_playwright

BASE = os.environ.get("CMS_STUDIO", "http://localhost:8793/cms")
WS = str(uuid.uuid4())
out = os.environ.get("SHOTS", "shots")
os.makedirs(out, exist_ok=True)
checks, logs = {}, []


def watch(page, who):
    page.on("pageerror", lambda e: logs.append((who, "pageerror", str(e))))
    page.on("console", lambda m: logs.append((who, m.type, m.text)) if m.type == "error" else None)


def signin(page, name):
    page.goto(f"{BASE}?workspace={WS}")
    page.fill(".signin input", name)
    page.click(".signin button.primary")
    page.wait_for_selector(".studio")


BIO = ".field[data-field='bio'] .ProseMirror"

with sync_playwright() as p:
    b = p.chromium.launch(**({"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {}))
    ctx = lambda: b.new_context(viewport={"width": 1440, "height": 900}, color_scheme=os.environ.get("THEME", "light"), device_scale_factor=2)
    alex, bea = ctx().new_page(), ctx().new_page()
    watch(alex, "alex")
    watch(bea, "bea")
    signin(alex, "alex")
    alex.click("nav .type:has-text('Author')")
    alex.click(".list header button:has-text('New')")
    alex.wait_for_selector(BIO)
    alex.fill(".field[data-field='name'] input", "Grace Hopper")
    alex.locator(BIO).click()
    alex.keyboard.type("Wrote the first compiler.")
    alex.wait_for_timeout(1500)
    url = alex.url

    signin(bea, "bea")
    bea.goto(url)
    bea.wait_for_selector(f"{BIO}:has-text('first compiler')", timeout=15000)

    # Both type at once: Alex at the start, Bea at the end, keystrokes interleaved.
    alex.locator(BIO).click()
    alex.keyboard.press("Control+Home")
    bea.locator(BIO).click()
    bea.keyboard.press("Control+End")
    for a, c in zip_longest("Rear admiral. ", " Coined debugging.", fillvalue=""):
        alex.keyboard.type(a)
        bea.keyboard.type(c)
    alex.wait_for_selector(".toolbar .co-editing", timeout=10000)
    checks["coEditing"] = alex.inner_text(".toolbar .co-editing")
    alex.wait_for_timeout(2500)
    checks["alex"] = alex.inner_text(BIO)
    checks["bea"] = bea.inner_text(BIO)
    alex.screenshot(path=f"{out}/c1-alex.png")
    bea.screenshot(path=f"{out}/c2-bea.png")

    # Saved: someone opening it later sees the merged text.
    alex.click("h1")
    bea.click("h1")
    alex.wait_for_timeout(2000)
    cora = ctx().new_page()
    watch(cora, "cora")
    signin(cora, "cora")
    cora.goto(url)
    cora.wait_for_selector(f"{BIO}:has-text('debugging')", timeout=15000)
    checks["cora"] = cora.inner_text(BIO)
    b.close()

print(json.dumps({**checks, "errors": logs}, indent=1))
expected = "Rear admiral. Wrote the first compiler. Coined debugging."
assert checks["alex"] == expected, checks["alex"]
assert checks["bea"] == expected, checks["bea"]
assert checks["cora"] == expected, checks["cora"]
assert "bea" in checks["coEditing"], checks["coEditing"]
assert not [l for l in logs if l[1] in ("pageerror", "error")], logs
print("studio co-editing walkthrough: ok")
