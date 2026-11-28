"""Drives the studio in Chrome against `npm run dev` (port 8793): two editors
and a reader. Needs Python Playwright (pip install playwright). Screenshots go
to $SHOTS (default ./shots); THEME=dark takes them in the dark theme. Exits
non-zero when a step fails.

    python3 scripts/studio-walkthrough.py
"""
import json, os, struct, sys, tempfile, uuid, zlib
from playwright.sync_api import sync_playwright

BASE = os.environ.get("CMS_STUDIO", "http://localhost:8793/cms")
WS = str(uuid.uuid4())
out = os.environ.get("SHOTS", "shots")
theme = os.environ.get("THEME", "light")
os.makedirs(out, exist_ok=True)
logs = []
checks = {}


def png(path, w=960, h=600):
    """A harbour at dusk, more or less: a gradient sky, a sea and a sun to put the focal point on."""
    rows = []
    for y in range(h):
        row = bytearray([0])
        for x in range(w):
            if (x - 690) ** 2 + (y - 210) ** 2 < 46 ** 2:
                r, g, b = 250, 205, 120
            elif y < h * 0.62:
                t = y / (h * 0.62)
                r, g, b = int(60 + 170 * t), int(70 + 80 * t), int(120 - 20 * t)
            else:
                t = (y - h * 0.62) / (h * 0.38)
                r, g, b = int(40 - 20 * t), int(60 - 30 * t), int(90 - 40 * t)
            row += bytes((r, g, b))
        rows.append(bytes(row))
    chunk = lambda k, d: struct.pack(">I", len(d)) + k + d + struct.pack(">I", zlib.crc32(k + d))
    data = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(b"".join(rows), 6)) + chunk(b"IEND", b"")
    open(path, "wb").write(data)


def watch(page, who):
    page.on("console", lambda m: logs.append((who, m.type, m.text)) if m.type == "error" else None)
    page.on("pageerror", lambda e: logs.append((who, "pageerror", str(e))))

    def onresp(r):
        if r.status >= 400:
            logs.append((who, r.status, r.request.method, r.url[-60:]))

    page.on("response", onresp)


def signin(page, name, role="3"):
    page.goto(f"{BASE}?workspace={WS}")
    page.fill(".signin input", name)
    labels = {"1": "Reader", "2": "Contributor", "3": "Editor", "5": "Admin"}
    page.click(".signin .listbox-trigger")
    page.click(f".popover li:has-text('{labels[role]}')")
    page.click(".signin button.primary")
    page.wait_for_selector(".studio")


def field(name):
    return f".field[data-field='{name}']"


with sync_playwright() as p:
    b = p.chromium.launch(**({"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {}))
    ctx = lambda: b.new_context(viewport={"width": 1440, "height": 900}, color_scheme=theme, device_scale_factor=2)
    mod = "Meta" if sys.platform == "darwin" else "Control"

    alex = ctx().new_page()
    watch(alex, "alex")
    signin(alex, "alex")
    alex.wait_for_selector(".home .tally-card")
    alex.screenshot(path=f"{out}/01-home-empty.png")

    # Media: upload an image.
    image = os.path.join(tempfile.mkdtemp(), "harbour-at-dusk.png")
    png(image)
    alex.click("nav .type:has-text('Media')")
    alex.set_input_files(".media input[type=file]", image)
    alex.wait_for_selector(".media-item img", timeout=15000)
    checks["mediaName"] = alex.inner_text(".media-item .media-name")
    alex.screenshot(path=f"{out}/02-media.png")

    # Author, created from the command palette, published through the review sheet.
    alex.keyboard.press(f"{mod}+k")
    alex.wait_for_selector(".palette")
    alex.keyboard.type("new auth")
    alex.screenshot(path=f"{out}/03-palette.png")
    alex.keyboard.press("Enter")
    alex.wait_for_selector(".document")
    alex.fill(f"{field('name')} input", "Ada Lovelace")
    alex.locator(f"{field('bio')} .ProseMirror").click()
    alex.keyboard.type("Wrote the first program, for an engine that was never built.")
    alex.click("h1")
    alex.wait_for_timeout(1200)
    alex.click(".actions button.primary:has-text('Review')")
    alex.wait_for_selector(".sheet .proof-row")
    alex.click(".sheet footer button.primary")
    alex.wait_for_selector(".doc-meta .state:has-text('Published') .rev:has-text('r1')", timeout=10000)

    # Post: fields, slug from title, a cover with a focal point, body under a lock.
    alex.click("nav .type:has-text('Post')")
    alex.click(".list header button:has-text('New')")
    alex.wait_for_selector(".document")
    alex.fill(f"{field('title')} input", "Hello, World")
    alex.wait_for_timeout(800)
    alex.click(f"{field('slug')} button:has-text('From title')")
    alex.fill(f"{field('summary')} textarea", "Notes from the first week of the studio.")
    alex.click(f"{field('section')} .listbox-trigger")
    alex.click(".popover li:has-text('Features')")
    alex.click(f"{field('featured')} .switch")
    alex.click(f"{field('publishOn')} .listbox-trigger")
    alex.wait_for_selector(".calendar")
    while "December 2026" not in alex.inner_text(".calendar-month"):
        alex.click(".calendar button[aria-label='Next month']")
    alex.click(".calendar .day:not(.out):text-is('1')")
    alex.click(f"{field('cover')} .image-empty")
    alex.wait_for_selector(".picker .media-pick img")
    alex.click(".picker .media-pick")
    alex.wait_for_selector(f"{field('cover')} .image-frame img", timeout=10000)
    alex.wait_for_function(f"document.querySelector(\"{field('cover')} .image-frame img\").naturalHeight > 0")
    alex.wait_for_timeout(1500)
    frame = alex.locator(f"{field('cover')} .image-frame").bounding_box()
    alex.mouse.click(frame["x"] + frame["width"] * 0.72, frame["y"] + frame["height"] * 0.35)
    alex.fill(f"{field('cover')} .row input", "The harbour at dusk, sun low over the water")
    alex.locator(f"{field('body')} .ProseMirror").click()
    alex.keyboard.type("First post from the studio. It covers the publishing flow and the review sheet.")
    alex.wait_for_timeout(600)
    url = alex.url

    # Bea opens the same post while Alex holds the body lock, and shows up beside it.
    bea = ctx().new_page()
    watch(bea, "bea")
    signin(bea, "bea")
    bea.goto(url)
    bea.wait_for_selector(".lock-note", timeout=10000)
    checks["lockNote"] = bea.inner_text(".lock-note")
    alex.wait_for_selector(".crumbs .avatar[data-tip='bea']", timeout=10000)
    alex.wait_for_selector(".list li .avatar[data-tip='bea']", timeout=10000)
    alex.screenshot(path=f"{out}/04-editing-with-bea-here.png")
    alex.click("h1")
    alex.wait_for_timeout(1500)
    bea.wait_for_selector(".lock-note", state="detached", timeout=10000)
    checks["beaBody"] = bea.inner_text(f"{field('body')} .ProseMirror")
    alex.click(f"{field('author')} .listbox-trigger")
    alex.click(".popover li:has-text('Ada Lovelace')")
    alex.wait_for_timeout(1200)
    checks["focal"] = alex.get_attribute(f"{field('cover')} .focal", "style")
    alex.click(".actions button.primary:has-text('Review')")
    alex.wait_for_selector(".sheet .proof-row")
    checks["firstPublishTitle"] = alex.inner_text(".sheet-title")
    alex.screenshot(path=f"{out}/05-review-first-publish.png")
    alex.keyboard.press(f"{mod}+Enter")
    alex.wait_for_selector(".doc-meta .state:has-text('Published') .rev:has-text('r1')", timeout=10000)

    # Bea edits the published post: proof marks in the list, the form and the review sheet.
    bea.wait_for_selector(".doc-meta .state:has-text('Published') .rev:has-text('r1')", timeout=10000)
    bea.click(".actions button:has-text('Edit')")
    bea.wait_for_selector(f"{field('title')} input:not([disabled])")
    bea.fill(f"{field('title')} input", "Hello again, World")
    bea.locator(f"{field('body')} .ProseMirror").click()
    bea.keyboard.press("End")
    bea.keyboard.type(" Editors see every change before it goes out.")
    bea.click("h1")
    bea.wait_for_timeout(1500)
    alex.wait_for_selector(".list li:has-text('Hello again, World') .dot.changes", timeout=10000)
    alex.click(".list .tab:has-text('In review')")
    checks["inReview"] = alex.inner_text(".list ul")
    alex.fill(".list .search input", "again")
    checks["search"] = alex.locator(".list li").count()
    alex.fill(".list .search input", "")
    checks["changedFields"] = bea.locator(".field.changed").count()
    bea.click(".actions button.primary:has-text('Review')")
    bea.wait_for_selector(".sheet .proof-row")
    checks["proofIns"] = bea.locator(".sheet ins").all_inner_texts()
    checks["proofDel"] = bea.locator(".sheet del").all_inner_texts()
    bea.screenshot(path=f"{out}/06-review-proof-marks.png")
    bea.click(".sheet footer button:has-text('Keep editing')")

    # Preview beside the form, draft against published.
    bea.keyboard.press(f"{mod}+.")
    bea.wait_for_selector(".preview .reader h1")
    bea.wait_for_selector(".preview .reader .cover", timeout=10000)
    checks["previewDraft"] = bea.inner_text(".preview .reader h1")
    checks["previewByline"] = bea.inner_text(".preview .reader .byline")
    bea.screenshot(path=f"{out}/07-preview-draft.png")
    bea.click(".preview .segmented button:has-text('Published')")
    checks["previewPublished"] = bea.inner_text(".preview .reader h1")

    # Alex's front page: the post waits for review, Bea is here, the publishes are listed.
    alex.click("nav .type:has-text('Home')")
    alex.wait_for_selector(".home .panel li:has-text('Hello again, World')", timeout=10000)
    alex.wait_for_selector(".home .panel li:has-text('bea')", timeout=10000)
    checks["home"] = alex.inner_text(".home-grid")
    alex.screenshot(path=f"{out}/08-home.png")

    # A reader sees published content only and cannot edit.
    rita = ctx().new_page()
    watch(rita, "rita")
    signin(rita, "rita", "1")
    rita.goto(url)
    rita.wait_for_selector(".document")
    checks["readerTitle"] = rita.inner_text(".doc-title")
    checks["readerActions"] = rita.inner_text(".actions")
    rita.screenshot(path=f"{out}/09-reader.png")

    # tapedb's identity at /cms; the same workspace under the app's brand at /newsroom.
    checks["tapedbBrand"] = alex.inner_text("nav .brand")
    checks["tapedbTitle"] = alex.title()
    nora = ctx().new_page()
    watch(nora, "nora")
    nora.goto(f"{BASE.rsplit('/', 1)[0]}/newsroom?workspace={WS}")
    nora.wait_for_selector(".signin .brand-name")
    nora.screenshot(path=f"{out}/10-newsroom-signin.png")
    nora.fill(".signin input", "nora")
    nora.click(".signin button.primary")
    nora.wait_for_selector(".home .tally-card")
    nora.click("nav .type:has-text('Post')")
    nora.click(".list li:has-text('Hello again, World')")
    nora.wait_for_selector(".document .doc-title")
    checks["newsroomBrand"] = nora.inner_text("nav .brand")
    checks["newsroomTitle"] = nora.title()
    checks["newsroomPowered"] = nora.inner_text("nav .powered")
    checks["newsroomAccent"] = nora.evaluate("getComputedStyle(document.querySelector('.actions .primary')).backgroundColor")
    checks["newsroomLogo"] = nora.evaluate("document.querySelector('.brand-logo').naturalWidth")
    checks["accentLabel"] = nora.inner_text(f"{field('accent')} .field-label .name")
    if nora.locator(".actions button:has-text('Edit')").count():
        nora.click(".actions button:has-text('Edit')")
    nora.wait_for_selector(f"{field('accent')} .nw-swatch:not([disabled])")
    nora.click(f"{field('accent')} .nw-swatch[aria-label='#5b3fa6']")
    nora.wait_for_timeout(1200)
    checks["accentCode"] = nora.input_value(f"{field('accent')} .nw-hex input")
    nora.screenshot(path=f"{out}/11-newsroom-document.png")
    nora.keyboard.press(f"{mod}+.")
    nora.wait_for_selector(".preview .nw-article h1")
    checks["nwPreview"] = nora.text_content(".preview .nw-article")
    checks["nwAccent"] = nora.evaluate("getComputedStyle(document.querySelector('.nw-flag')).backgroundColor")
    nora.screenshot(path=f"{out}/12-newsroom-preview.png")
    nora.click("nav .type:has-text('Home')")
    nora.wait_for_selector(".panel:has-text('Content health') .panel-body")
    nora.wait_for_selector(".panel:has-text('Content health') .nw-muted:not(:has-text('Checking')), .panel:has-text('Content health') .nw-health")
    checks["nwHealth"] = nora.inner_text(".panel:has-text('Content health') .panel-body")
    nora.screenshot(path=f"{out}/13-newsroom-home.png")
    # A preview link: anyone with it reads the draft, no account needed.
    alex.click("nav .type:has-text('Post')")
    alex.click(".list li:has-text('Hello again, World')")
    alex.click(".actions button[aria-label='Share a preview link']")
    link = alex.get_attribute(".share-link input", "value") or alex.input_value(".share-link input")
    guest = ctx().new_page()
    watch(guest, "guest")
    guest.goto(link)
    guest.wait_for_selector(".share .reader h1")
    checks["shared"] = guest.inner_text(".share .reader h1")
    checks["shareNote"] = guest.inner_text(".share-note")
    guest.screenshot(path=f"{out}/16-preview-link.png")

    # Releases: two authors into one release, published together; a third scheduled from the review sheet.
    for who in ["Grace Hopper", "Alan Kay"]:
        alex.click("nav .type:has-text('Author')")
        alex.click(".list header button:has-text('New')")
        alex.wait_for_selector(".document")
        alex.fill(f"{field('name')} input", who)
        alex.wait_for_timeout(900)
        alex.click(".actions button[aria-label='Add to release']")
        if who == "Grace Hopper":
            alex.click(".menu button:has-text('New release')")
            alex.wait_for_selector(".release-items li:has-text('Grace Hopper')")
            alex.fill(".title-input", "Pioneers")
            alex.click(".schedule")
            alex.wait_for_timeout(800)
        else:
            alex.click(".menu button:has-text('Pioneers')")
            alex.wait_for_selector(".notice.ok:has-text('Added to Pioneers')")
    alex.click("nav .type:has-text('Releases')")
    alex.click(".list li:has-text('Pioneers')")
    alex.wait_for_selector(".release-items li:has-text('Alan Kay')")
    checks["releaseItems"] = alex.locator(".release-items li").count()
    alex.screenshot(path=f"{out}/14-release.png")
    alex.click(".actions button:has-text('Publish now')")
    alex.wait_for_selector(".doc-meta .state:has-text('Published')", timeout=15000)
    alex.click("nav .type:has-text('Author')")
    alex.wait_for_selector(".list li:has-text('Alan Kay') .rev:has-text('r1')", timeout=15000)
    alex.click(".list header button:has-text('New')")
    alex.wait_for_selector(".document")
    alex.fill(f"{field('name')} input", "Barbara Liskov")
    alex.wait_for_timeout(900)
    alex.click(".actions button.primary:has-text('Review')")
    alex.wait_for_selector(".sheet .proof-row")
    alex.click(".sheet footer button:has-text('Schedule')")
    alex.click(".sheet footer button:text-is('Schedule')")
    alex.wait_for_selector(".notice.ok:has-text('Scheduled for')", timeout=10000)
    alex.wait_for_selector("nav .type:has-text('Releases') .nav-count:has-text('1')", timeout=10000)
    alex.click("nav .type:has-text('Releases')")
    alex.click(".list li:has-text('Barbara Liskov')")
    alex.wait_for_selector(".schedule:has-text('Publishes at')")
    checks["scheduled"] = alex.inner_text(".doc-meta .state")
    alex.screenshot(path=f"{out}/15-scheduled.png")

    # /cms has no extension: the same field falls back to a text input.
    alex.click("nav .type:has-text('Post')")
    alex.click(".list li:has-text('Hello again, World')")
    alex.wait_for_selector(f"{field('accent')} .grow input")
    b.close()

print(json.dumps({**checks, "errors": logs}, indent=1))
assert checks["mediaName"] == "harbour-at-dusk.png", checks["mediaName"]
assert "alex is editing" in checks["lockNote"], checks["lockNote"]
assert "First post from the studio." in checks["beaBody"]
assert "left: 72%" in checks["focal"] and "top: 35%" in checks["focal"], checks["focal"]
assert checks["firstPublishTitle"] == "First publish"
assert "Hello again, World" in checks["inReview"] and "Hello, World\n" not in checks["inReview"]
assert checks["search"] == 1, checks["search"]
assert checks["changedFields"] == 2, checks["changedFields"]
assert [t.strip() for t in checks["proofIns"]][:1] == ["again"] and any("Editors see every change" in t for t in checks["proofIns"]), checks["proofIns"]
assert checks["proofDel"] == [], checks["proofDel"]
assert checks["previewDraft"] == "Hello again, World" and checks["previewPublished"] == "Hello, World"
assert checks["previewByline"] == "By Ada Lovelace", checks["previewByline"]
assert checks["readerTitle"] == "Hello, World"
assert "Edit" not in checks["readerActions"] and "Review" not in checks["readerActions"]
assert not [l for l in logs if l[1] == "pageerror" or isinstance(l[1], int) or l[1] == "error"], logs
assert checks["tapedbBrand"].replace("\n", " ") == "tapedb. CMS", checks["tapedbBrand"]
assert checks["tapedbTitle"] == "tapedb CMS"
assert checks["newsroomBrand"] == "Northwind Newsroom" and checks["newsroomTitle"] == "Northwind Newsroom"
assert checks["newsroomPowered"] == "Built on tapedb"
assert checks["newsroomAccent"] in ("rgb(15, 107, 115)", "rgb(92, 196, 201)"), checks["newsroomAccent"]
assert checks["newsroomLogo"] > 0
assert checks["accentLabel"] == "Accent colour"
assert checks["accentCode"] == "#5b3fa6", checks["accentCode"]
assert "Featured" in checks["nwPreview"] and "FEATURES" in checks["nwPreview"].upper() and "Hello again, World" in checks["nwPreview"], checks["nwPreview"]
assert checks["nwAccent"] == "rgb(91, 63, 166)", checks["nwAccent"]
assert "Every published post" in checks["nwHealth"] or "Hello" in checks["nwHealth"], checks["nwHealth"]
assert checks["shared"] == "Hello again, World", checks["shared"]
assert checks["shareNote"].startswith("Unpublished draft"), checks["shareNote"]
assert checks["releaseItems"] == 2, checks["releaseItems"]
assert checks["scheduled"].startswith("Publishes "), checks["scheduled"]
print("studio walkthrough: ok")
