"""Drives the studio at phone width (390 x 844) against `npm run dev` (port
8793) and fails when a page is wider than the screen, the document gets less
than the screen's width, or a narrow-screen control is missing, and checks
that none of those controls show at 1440 px. The studio
once kept its 240 + 340 px desktop columns on a phone and left the document
almost no room; nothing checked below 1440 px. Needs Python Playwright.
Screenshots go to $SHOTS (default ./shots/narrow).

    python3 scripts/studio-narrow-walkthrough.py
"""
import os, sys, uuid
from playwright.sync_api import sync_playwright

BASE = os.environ.get("CMS_STUDIO", "http://localhost:8793/cms")
WS = str(uuid.uuid4())
out = os.environ.get("SHOTS", "shots/narrow")
os.makedirs(out, exist_ok=True)
W, H = 390, 844
problems = []


def fits(page, where):
    """Nothing scrolls sideways: the page, and every scrolling pane in it."""
    wide = page.evaluate(
        """(w) => {
          const out = [];
          if (document.documentElement.scrollWidth > w + 1) out.push('page ' + document.documentElement.scrollWidth);
          for (const el of document.querySelectorAll('.studio > *, .document, .list, .home, .media, .split, .preview')) {
            const r = el.getBoundingClientRect();
            if (getComputedStyle(el).display === 'none' || getComputedStyle(el).position === 'fixed') continue;
            if (r.right > w + 1) out.push((el.className || el.tagName) + ' ends at ' + Math.round(r.right));
            if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== 'hidden') out.push((el.className || el.tagName) + ' scrolls sideways (' + el.scrollWidth + ')');
          }
          return out;
        }""",
        W,
    )
    for item in wide:
        problems.append(f"{where}: {item}")


def shot(page, name):
    page.screenshot(path=f"{out}/{name}.png")


with sync_playwright() as p:
    b = p.chromium.launch(**({"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {}))
    try:
        page = b.new_context(viewport={"width": W, "height": H}, device_scale_factor=2, is_mobile=True, has_touch=True).new_page()
        page.on("pageerror", lambda e: problems.append(f"pageerror: {e}"))

        page.goto(f"{BASE}?workspace={WS}")
        page.fill(".signin input", "alex")
        page.click(".signin .listbox-trigger")
        page.click(".popover li:has-text('Editor')")
        page.click(".signin button.primary")
        page.wait_for_selector(".home .tally-card")
        if not page.is_visible(".bar"):
            problems.append("home: no top bar")
        if page.locator("nav.types").bounding_box()["x"] >= 0:
            problems.append("home: the nav is on screen before the menu is opened")
        fits(page, "home")
        shot(page, "01-home")

        page.click(".bar button[aria-label='Menu']")
        page.wait_for_timeout(300)
        if page.locator("nav.types").bounding_box()["x"] < 0:
            problems.append("menu: the drawer did not open")
        shot(page, "02-menu")
        page.click("nav .type:has-text('Post')")
        page.wait_for_selector(".list header")
        page.wait_for_timeout(300)
        if page.locator("nav.types").bounding_box()["x"] >= 0:
            problems.append("list: the drawer stayed open after picking a type")
        fits(page, "list")
        shot(page, "03-list")

        page.click(".list header button:has-text('New')")
        page.wait_for_selector(".document")
        page.fill(".field[data-field='title'] input", "Written on a phone")
        page.wait_for_timeout(600)
        if page.is_visible(".list"):
            problems.append("document: the list is still showing beside it")
        width = page.locator(".document").bounding_box()["width"]
        if width < W - 2:
            problems.append(f"document: {round(width)} px wide on a {W} px screen")
        if not page.is_visible(".bar button[aria-label^='Back']"):
            problems.append("document: no back button")
        fits(page, "document")
        shot(page, "04-document")

        page.click(".bar button[aria-label^='Back']")
        page.wait_for_selector(".list header")
        if page.is_visible(".editor"):
            problems.append("back: the empty editor is showing instead of the list")
        shot(page, "05-back-to-list")

        page.click(".bar button[aria-label='Jump to']")
        page.wait_for_selector(".palette")
        fits(page, "palette")
        shot(page, "06-palette")

        # And the other way round: on a wide screen none of the narrow-screen controls show.
        wide = b.new_context(viewport={"width": 1440, "height": 900}).new_page()
        wide.goto(f"{BASE}?workspace={WS}")
        wide.fill(".signin input", "alex")
        wide.click(".signin .listbox-trigger")
        wide.click(".popover li:has-text('Editor')")
        wide.click(".signin button.primary")
        wide.wait_for_selector(".home .tally-card")
        for selector in (".bar", "button.nav-close", ".nav-scrim"):
            if wide.is_visible(selector):
                problems.append(f"wide: {selector} shows at 1440 px")
    except Exception as error:  # a missing control stops the run; report it with the rest
        problems.append(f"stopped: {str(error).splitlines()[0]}")
    finally:
        b.close()

if problems:
    print("narrow walkthrough failed:")
    for item in problems:
        print("  -", item)
    sys.exit(1)
print(f"narrow walkthrough passed at {W}x{H}; screenshots in {out}")
