function addScrollLock(app) {
  const container = document.querySelector("#viewerContainer");
  const { ScrollMode } = window.PDFViewerApplicationConstants;
  const button = document.createElement("button");
  button.id = "readerScrollLock";
  button.type = "button";
  button.setAttribute("aria-label", "Vertical scroll lock");
  button.setAttribute("aria-keyshortcuts", "V");
  button.innerHTML = `<svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24"
    fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
    <path d="M6 3v18M3 6l3-3 3 3M3 18l3 3 3-3"/>
    <rect x="12" y="10" width="10" height="9" rx="2"/>
    <path class="shackle" d="M14 10V7a3 3 0 0 1 6 0v3"/>
  </svg>`;
  const center = document.createElement("button");
  center.id = "readerCenter";
  center.type = "button";
  center.title = "Center page horizontally (C)";
  center.setAttribute("aria-label", "Center page horizontally");
  center.setAttribute("aria-keyshortcuts", "C");
  center.innerHTML = `<svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24"
    fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
    <path d="M12 3v18M2 12h7m-3-3 3 3-3 3M22 12h-7m3-3-3 3 3 3"/>
  </svg>`;
  document.querySelector("#toolbarViewerMiddle").append(center, button);

  // Center the current page in the visible area, excluding the sidebar.
  function centerPage() {
    const viewer = app.pdfViewer;
    const page = viewer.getPageView(viewer.currentPageNumber - 1)?.div;
    if (!page || container.scrollWidth <= container.clientWidth) return;
    const rect = page.getBoundingClientRect();
    const left = container.getBoundingClientRect().left + container.clientLeft;
    const dx = rect.left + rect.width / 2 - left - container.clientWidth / 2;
    if (Math.abs(dx) > 0.5) container.scrollLeft += dx;
  }
  center.onclick = centerPage;

  let locked = false;
  function setLocked(enabled) {
    if (enabled && app.pdfViewer.scrollMode === ScrollMode.HORIZONTAL) {
      app.pdfViewer.scrollMode = ScrollMode.VERTICAL;
    }
    locked = enabled;
    container.classList.toggle("verticalOnly", enabled);
    if (locked) centerPage();
    button.setAttribute("aria-pressed", String(enabled));
    button.title = enabled
      ? "Allow horizontal scrolling (V)"
      : "Center and lock vertical scrolling (V)";
  }
  setLocked(false);
  button.onclick = () => setLocked(!locked);

  function keepCentered() {
    if (locked) centerPage();
  }
  container.addEventListener("scroll", keepCentered);
  new ResizeObserver(keepCentered).observe(container);
  for (const event of ["scalechanging", "rotationchanging", "pagechanging"]) {
    app.eventBus.on(event, () => {
      if (locked) requestAnimationFrame(keepCentered);
    });
  }
  app.eventBus.on("scrollmodechanged", ({ mode }) => {
    if (mode === ScrollMode.HORIZONTAL) setLocked(false);
  });

  window.addEventListener("keydown", (event) => {
    if (
      event.defaultPrevented ||
      event.repeat ||
      event.isComposing ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      event.shiftKey ||
      event.target.isContentEditable ||
      event.target.closest?.("input, textarea, select, dialog, [role=textbox]")
    )
      return;
    const key = event.key.toLowerCase();
    if (key === "c" || key === "v") {
      event.preventDefault();
      (key === "c" ? center : button).click();
    }
  });
}

document.addEventListener("webviewerloaded", async () => {
  const icon = document.createElement("link");
  icon.rel = "icon";
  icon.href = "data:,";
  document.head.append(icon);
  const app = window.PDFViewerApplication;
  const paper = window.frameElement?.dataset.paper;
  if (
    !paper ||
    !/^(?:\d{4}\.\d{4,5}|[a-z-]+(?:\.[A-Z]{2})?\/\d{7})(?:v[1-9]\d*)?$/.test(
      paper,
    )
  ) {
    location.replace("/read");
    return;
  }
  const pdf = `https://arxiv.org/pdf/${paper}`;
  const toolbar = document.querySelector("#toolbarViewerRight");
  toolbar.insertAdjacentHTML(
    "afterbegin",
    `
    <label class="readerField fontField"><span>Aa</span>
      <select id="readerFont" aria-label="Paper font" disabled>
        <option value="original">Original</option>
        <option value="next">Atkinson Hyperlegible Next</option>
        <option value="atkinson">Atkinson Hyperlegible</option>
      </select>
    </label>
    <label class="readerField themeField">
      <select id="readerTheme" aria-label="Page theme">
        <option value="warm">Warm Paper</option>
        <option value="dim">Dim</option>
        <option value="paper">Paper</option>
        <option value="sepia">Sepia</option>
        <option value="dark">Dark</option>
      </select>
    </label>
    <span id="readerStatus" role="status" hidden></span>
  `,
  );
  document.querySelector("#viewsManagerToggleButton").insertAdjacentHTML(
    "afterend",
    `<a class="readerBack" href="/read" target="_top" aria-label="Read another paper" title="Read another paper">←</a>
    <a class="readerTitle" href="${pdf}" target="_blank" rel="noopener">arXiv · ${paper} ↗</a>`,
  );
  const font = document.querySelector("#readerFont");
  const theme = document.querySelector("#readerTheme");
  const status = document.querySelector("#readerStatus");
  font.value = localStorage.readerTypeface || "next";
  theme.value = localStorage.readerPalette || "warm";
  const url = new URL(location.href);
  if (url.searchParams.get("theme") === "dim") {
    theme.value = "dim";
    url.searchParams.delete("theme");
    history.replaceState(history.state, "", url);
  }
  theme.onchange = () => {
    document.documentElement.dataset.theme = localStorage.readerPalette =
      theme.value;
  };
  theme.onchange();
  window.PDFViewerApplicationOptions.setAll({
    defaultZoomValue: window.innerWidth >= 1060 ? "125" : "auto",
    sidebarViewOnLoad: 0,
    defaultUrl: "",
    enableScripting: false,
    fontExtraProperties: true,
    annotationEditorMode: -1,
    disablePreferences: true,
  });

  await app.initializedPromise;
  const viewer = app.pdfViewer;
  addScrollLock(app);
  // Select Outline without expanding the sidebar. PDF.js falls back to Pages
  // when the document has no bookmarks.
  app.eventBus.on("documentinit", () => {
    app.viewsManager.switchView(2);
    viewer.focus();
  });
  function redraw() {
    for (let i = 0; i < viewer.pagesCount; i++) viewer.getPageView(i).reset();
    viewer.update();
  }
  theme.addEventListener("change", redraw);

  const loaded = new Set(["original"]);
  async function applyFont() {
    const face = font.value;
    font.disabled = true;
    status.hidden = true;
    try {
      if (!loaded.has(face)) {
        const files =
          face === "next"
            ? [
                ["AtkinsonHyperlegibleNext", "100 900"],
                ["AtkinsonHyperlegibleNext-Italic", "100 900"],
              ]
            : [
                ["Regular", "400"],
                ["Italic", "400"],
                ["Bold", "700"],
                ["BoldItalic", "700"],
              ];
        const fonts = await Promise.all(
          files.map(([file, weight]) =>
            new FontFace(face, `url(/reader/${file}.ttf)`, {
              weight,
              style: file.includes("Italic") ? "italic" : "normal",
            }).load(),
          ),
        );
        for (const item of fonts) document.fonts.add(item);
        loaded.add(face);
      }
      document.documentElement.dataset.readerFamily =
        face === "original" ? "" : face;
      localStorage.readerTypeface = face;
    } catch {
      font.value = "original";
      document.documentElement.dataset.readerFamily = "";
      status.textContent = "Font unavailable. Showing the original PDF.";
      status.hidden = false;
    } finally {
      font.disabled = false;
      redraw();
    }
  }
  font.onchange = applyFont;
  await applyFont();
  try {
    await app.open({ url: pdf });
  } catch {
    status.hidden = false;
    status.innerHTML = `Couldn’t load this paper. <a href="${pdf}" target="_blank" rel="noopener">Open on arXiv</a> or <a href="/read" target="_top">try another link</a>.`;
  }
});
