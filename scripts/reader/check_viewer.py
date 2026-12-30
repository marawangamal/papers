# /// script
# dependencies = ["playwright"]
# ///
"""Smoke-test the running reader in Chrome with uv run scripts/reader/check_viewer.py."""

import os

from playwright.sync_api import sync_playwright

if __name__ == "__main__":
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="chrome")
        tab = browser.new_page(viewport={"width": 1280, "height": 810})
        tab.set_default_timeout(30000)
        requests = []
        errors = []
        tab.on("pageerror", errors.append)
        tab.on("request", lambda request: requests.append(request.url))
        tab.goto(os.getenv("READER_URL", "http://localhost:3000/read"))
        reader_url = tab.url
        field = tab.get_by_label("arXiv link")
        for invalid in [
            "2106.04619",
            "https://arxiv.org.example.org/pdf/2106.04619",
            "https://arxiv.org/help",
        ]:
            field.fill(invalid)
            field.press("Enter")
            tab.get_by_text("Paste an arXiv abstract", exact=False).wait_for()
        field.fill("https://arxiv.org/pdf/2106.04619v4.pdf#page=3")
        field.press("Enter")
        page = tab.wait_for_selector("iframe").content_frame()
        page.wait_for_selector('.page[data-page-number="1"] .textLayer span')
        assert tab.url == reader_url
        assert len(browser.contexts[0].pages) == 1
        tab.keyboard.press("v")
        page.wait_for_selector('#readerScrollLock[aria-pressed="true"]')
        tab.keyboard.press("v")
        page.click("#viewsManagerToggleButton")
        page.wait_for_selector("#outlinesView a")
        page.click("#viewsManagerToggleButton")
        page.select_option("#scaleSelect", "2")
        page.wait_for_function(
            "() => viewerContainer.scrollWidth > viewerContainer.clientWidth"
        )
        page.fill("#pageNumber", "8")
        page.press("#pageNumber", "Enter")
        page.wait_for_function(
            "() => PDFViewerApplication.pdfViewer.currentPageNumber === 8"
        )
        page.wait_for_selector('.page[data-page-number="8"] .textLayer span')
        page.evaluate("viewerContainer.scrollLeft = 120")
        page.wait_for_function("() => viewerContainer.scrollLeft === 120")
        centered = """() => {
            const page = PDFViewerApplication.pdfViewer.getPageView(7).div.getBoundingClientRect();
            const area = viewerContainer.getBoundingClientRect();
            return Math.abs(page.left + page.width / 2 - area.left - viewerContainer.clientWidth / 2) <= 1;
        }"""
        page.click("#readerScrollLock")
        page.wait_for_function(centered)
        page.click("#viewsManagerToggleButton")
        page.wait_for_selector("#outlinesView a")
        page.wait_for_timeout(350)
        assert page.evaluate(f"({centered})()")
        page.click("#viewsManagerToggleButton")
        page.wait_for_timeout(350)
        page.click("#zoomInButton")
        page.wait_for_function(centered)
        page.click("#zoomOutButton")
        page.wait_for_function(centered)
        top = page.evaluate("viewerContainer.scrollTop")
        tab.mouse.move(650, 400)
        tab.mouse.wheel(150, 230)
        page.wait_for_function("y => viewerContainer.scrollTop > y", arg=top)
        assert page.evaluate(f"({centered})()")
        x = page.evaluate("viewerContainer.scrollLeft")
        tab.keyboard.press("v")
        tab.mouse.wheel(150, 0)
        page.wait_for_function("x => viewerContainer.scrollLeft > x", arg=x)
        top = page.evaluate("viewerContainer.scrollTop")
        tab.keyboard.press("c")
        page.wait_for_function(centered)
        assert page.evaluate("viewerContainer.scrollTop") == top
        page.evaluate("viewerContainer.scrollLeft = 0")
        page.click("#readerCenter")
        page.wait_for_function(centered)
        assert page.get_attribute("#readerScrollLock", "aria-pressed") == "false"
        page.wait_for_timeout(500)
        state = "[pageNumber.value,viewerContainer.scrollTop,PDFViewerApplication.pdfViewer.currentScale]"
        before = page.evaluate(state)
        assert before[0] == "8"
        images = {}
        for face in ["original", "atkinson", "next", "original", "next"]:
            page.select_option("#readerFont", face)
            page.wait_for_function(
                "face => !readerFont.disabled && readerFont.value === face", arg=face
            )
            page.wait_for_function(
                "() => PDFViewerApplication.pdfViewer.getPageView(7).renderingState === 3"
            )
            assert page.evaluate(state) == before
            image = page.evaluate(
                """document.querySelector('.page[data-page-number="8"] canvas').toDataURL()"""
            )
            assert images.setdefault(face, image) == image
        assert len(set(images.values())) == 3
        assert [
            url for url in requests if url.startswith("https://arxiv.org/pdf/")
        ] == ["https://arxiv.org/pdf/2106.04619v4"]
        page.click("#viewFindButton")
        page.press("#findInput", "v")
        assert page.input_value("#findInput") == "v"
        assert page.get_attribute("#readerScrollLock", "aria-pressed") == "false"
        page.fill("#findInput", "learning")
        page.wait_for_function("() => findResultsCount.textContent.includes('121')")
        tab.keyboard.press("Escape")
        with tab.expect_download() as download:
            page.click("#downloadButton")
        assert download.value.path().read_bytes().startswith(b"%PDF-")
        page.click(".readerBack")
        field.fill("https://arxiv.org/html/1706.03762")
        field.press("Enter")
        page = tab.wait_for_selector("iframe").content_frame()
        page.wait_for_selector('.page[data-page-number="1"] .textLayer span')
        assert tab.url == reader_url
        assert len(browser.contexts[0].pages) == 1
        assert page.evaluate("PDFViewerApplication.pagesCount") > 1
        assert not errors, errors
        browser.close()
        print(
            "Passed scroll lock, font switching, position, single PDF request, search and original download."
        )
