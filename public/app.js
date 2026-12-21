(function () {
  "use strict";

  const Engine = window.CMYEngine;

  // Konfigurasi worker PDF.js jika CDN berhasil dimuat
  if (window.pdfjsLib) {
    window.pdfjsLib.GlobalWorkerOptions.workerSrc =
      "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js";
  }

  const state = {
    sourceType: null, // "pdf" | "image" | "text" | "test-strip"
    fileName: "dokumen",
    pdfDoc: null,
    pageCount: 0,
    currentPage: 1,
    pageCache: new Map(), // pageNumber -> HTMLCanvasElement (original)
    isRawTestStrip: false,

    // Parameter CMY
    selectedPresetId: Engine.PRESETS[0].id,
    c: Engine.PRESETS[0].c,
    m: Engine.PRESETS[0].m,
    y: Engine.PRESETS[0].y,
    gamma: 1.1,
    chromaThreshold: 0.18,
    cleanBackground: true,
    paperSize: "a4",

    // Tampilan
    viewMode: "converted", // "converted" | "split" | "original" | "sim-k-broken"
    splitPercent: 50
  };

  // Referensi elemen DOM
  const els = {
    tabFile: document.getElementById("tab-file"),
    tabText: document.getElementById("tab-text"),
    panelFile: document.getElementById("panel-file"),
    panelText: document.getElementById("panel-text"),

    dropzone: document.getElementById("dropzone"),
    fileInput: document.getElementById("file-input"),
    fileMeta: document.getElementById("file-meta"),
    fileName: document.getElementById("file-name"),
    btnClearFile: document.getElementById("btn-clear-file"),

    quickTextTitle: document.getElementById("quick-text-title"),
    quickTextBody: document.getElementById("quick-text-body"),
    quickTextSize: document.getElementById("quick-text-size"),
    btnRenderText: document.getElementById("btn-render-text"),

    presetList: document.getElementById("preset-list"),
    hexReadout: document.getElementById("hex-readout"),
    sliderC: document.getElementById("slider-c"),
    sliderM: document.getElementById("slider-m"),
    sliderY: document.getElementById("slider-y"),
    valC: document.getElementById("val-c"),
    valM: document.getElementById("val-m"),
    valY: document.getElementById("val-y"),
    tacValue: document.getElementById("tac-value"),
    tacBar: document.getElementById("tac-bar"),
    tacNote: document.getElementById("tac-note"),

    sliderGamma: document.getElementById("slider-gamma"),
    valGamma: document.getElementById("val-gamma"),
    sliderChroma: document.getElementById("slider-chroma"),
    valChroma: document.getElementById("val-chroma"),
    chkCleanBg: document.getElementById("chk-clean-bg"),
    paperSize: document.getElementById("paper-size"),

    modeBtns: Array.from(document.querySelectorAll(".mode-btn")),
    pageNav: document.getElementById("page-nav"),
    btnPrevPage: document.getElementById("btn-prev-page"),
    btnNextPage: document.getElementById("btn-next-page"),
    pageIndicator: document.getElementById("page-indicator"),

    btnDownloadPng: document.getElementById("btn-download-png"),
    btnDownloadPdf: document.getElementById("btn-download-pdf"),
    btnPrint: document.getElementById("btn-print"),

    statusBanner: document.getElementById("status-banner"),
    emptyState: document.getElementById("empty-state"),
    loadingState: document.getElementById("loading-state"),
    loadingText: document.getElementById("loading-text"),
    errorState: document.getElementById("error-state"),
    errorMessage: document.getElementById("error-message"),
    btnErrorReset: document.getElementById("btn-error-reset"),

    btnEmptyUpload: document.getElementById("btn-empty-upload"),
    btnEmptyTest: document.getElementById("btn-empty-test"),
    btnTestStrip: document.getElementById("btn-test-strip"),

    previewWrapper: document.getElementById("preview-wrapper"),
    canvasOutput: document.getElementById("canvas-output"),
    canvasOriginal: document.getElementById("canvas-original"),
    splitOverlay: document.getElementById("split-overlay"),
    splitDivider: document.getElementById("split-divider"),
    splitControlRow: document.getElementById("split-control-row"),
    splitRange: document.getElementById("split-range"),
    simCaption: document.getElementById("sim-caption"),

    printArea: document.getElementById("print-area"),

    guideModal: document.getElementById("guide-modal"),
    btnOpenGuide: document.getElementById("btn-open-guide"),
    btnCloseGuide: document.getElementById("btn-close-guide"),
    btnGuideOk: document.getElementById("btn-guide-ok"),
    btnGuideTest: document.getElementById("btn-guide-test")
  };

  let renderTimer = null;
  let lastFocusedBeforeModal = null;

  function init() {
    renderPresetButtons();
    syncCmyReadouts();
    bindEvents();
  }

  function renderPresetButtons() {
    els.presetList.innerHTML = "";
    Engine.PRESETS.forEach((preset) => {
      const hex = Engine.cmyToHex(preset.c, preset.m, preset.y);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "preset-btn" + (preset.id === state.selectedPresetId ? " is-selected" : "");
      btn.setAttribute("role", "radio");
      btn.setAttribute("aria-checked", preset.id === state.selectedPresetId ? "true" : "false");
      btn.dataset.presetId = preset.id;

      btn.innerHTML =
        `<span class="preset-swatch" style="background:${hex}" aria-hidden="true"></span>` +
        `<span class="preset-info">` +
          `<span class="preset-name">${preset.name}</span>` +
          `<span class="preset-desc">${preset.desc}</span>` +
        `</span>`;

      btn.addEventListener("click", () => {
        state.selectedPresetId = preset.id;
        state.c = preset.c;
        state.m = preset.m;
        state.y = preset.y;
        updatePresetSelectionUI();
        syncCmyReadouts();
        scheduleReprocess();
      });

      els.presetList.appendChild(btn);
    });
  }

  function updatePresetSelectionUI() {
    const btns = els.presetList.querySelectorAll(".preset-btn");
    btns.forEach((btn) => {
      const isSelected = btn.dataset.presetId === state.selectedPresetId;
      btn.classList.toggle("is-selected", isSelected);
      btn.setAttribute("aria-checked", isSelected ? "true" : "false");
    });
  }

  function syncCmyReadouts() {
    els.sliderC.value = String(state.c);
    els.sliderM.value = String(state.m);
    els.sliderY.value = String(state.y);
    els.valC.textContent = state.c + "%";
    els.valM.textContent = state.m + "%";
    els.valY.textContent = state.y + "%";

    const hex = Engine.cmyToHex(state.c, state.m, state.y);
    els.hexReadout.textContent = hex;
    els.hexReadout.style.borderLeft = `12px solid ${hex}`;

    const tac = state.c + state.m + state.y;
    els.tacValue.textContent = tac + "%";
    const pct = Math.min(100, Math.round((tac / 300) * 100));
    els.tacBar.style.width = pct + "%";

    if (tac > 265) {
      els.tacBar.style.background = "#b45309";
      els.tacNote.textContent = "Tinta sangat basah untuk HVS 70gsm. Kurangi sedikit jika kertas bergelombang.";
      els.tacNote.className = "ink-note is-warn";
    } else if (tac < 150) {
      els.tacBar.style.background = "#475569";
      els.tacNote.textContent = "Campuran cukup terang. Naikkan C/M/Y jika teks ingin lebih gelap.";
      els.tacNote.className = "ink-note";
    } else {
      els.tacBar.style.background = "#12244d";
      els.tacNote.textContent = "Takaran tinta seimbang untuk kertas HVS 70-80gsm.";
      els.tacNote.className = "ink-note";
    }
  }

  function bindEvents() {
    // Tab Sumber Dokumen
    els.tabFile.addEventListener("click", () => switchSourceTab("file"));
    els.tabText.addEventListener("click", () => switchSourceTab("text"));

    // Upload & Drag-drop
    els.fileInput.addEventListener("change", (e) => {
      if (e.target.files && e.target.files[0]) {
        handleFile(e.target.files[0]);
      }
    });

    els.dropzone.addEventListener("dragover", (e) => {
      e.preventDefault();
      els.dropzone.classList.add("is-dragover");
    });

    els.dropzone.addEventListener("dragleave", () => {
      els.dropzone.classList.remove("is-dragover");
    });

    els.dropzone.addEventListener("drop", (e) => {
      e.preventDefault();
      els.dropzone.classList.remove("is-dragover");
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) {
        handleFile(e.dataTransfer.files[0]);
      }
    });

    els.btnClearFile.addEventListener("click", () => {
      els.fileInput.value = "";
      els.fileInput.click();
    });

    els.btnEmptyUpload.addEventListener("click", () => {
      switchSourceTab("file");
      els.fileInput.click();
    });

    els.btnErrorReset.addEventListener("click", () => {
      showStageState("empty");
      els.fileInput.value = "";
    });

    // Teks cepat
    els.btnRenderText.addEventListener("click", handleQuickText);

    // Lembar Uji Warna
    els.btnTestStrip.addEventListener("click", loadTestStrip);
    els.btnEmptyTest.addEventListener("click", loadTestStrip);
    els.btnGuideTest.addEventListener("click", () => {
      closeGuideModal();
      loadTestStrip();
    });

    // Slider CMY manual
    const onManualCmyChange = () => {
      state.c = Number(els.sliderC.value);
      state.m = Number(els.sliderM.value);
      state.y = Number(els.sliderY.value);
      state.selectedPresetId = null;
      updatePresetSelectionUI();
      syncCmyReadouts();
      scheduleReprocess();
    };
    els.sliderC.addEventListener("input", onManualCmyChange);
    els.sliderM.addEventListener("input", onManualCmyChange);
    els.sliderY.addEventListener("input", onManualCmyChange);

    // Kontrol ketajaman & kertas
    els.sliderGamma.addEventListener("input", () => {
      state.gamma = Number(els.sliderGamma.value) / 100;
      els.valGamma.textContent = state.gamma.toFixed(2);
      scheduleReprocess();
    });

    els.sliderChroma.addEventListener("input", () => {
      const pct = Number(els.sliderChroma.value);
      state.chromaThreshold = pct / 100;
      els.valChroma.textContent = pct + "%";
      scheduleReprocess();
    });

    els.chkCleanBg.addEventListener("change", () => {
      state.cleanBackground = els.chkCleanBg.checked;
      scheduleReprocess();
    });

    els.paperSize.addEventListener("change", () => {
      state.paperSize = els.paperSize.value;
      if (state.sourceType === "text") {
        handleQuickText();
      }
    });

    // Mode tampilan pratinjau
    els.modeBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        state.viewMode = btn.dataset.mode;
        els.modeBtns.forEach((b) => b.classList.toggle("is-active", b === btn));
        renderCurrentPage();
      });
    });

    els.splitRange.addEventListener("input", () => {
      state.splitPercent = Number(els.splitRange.value);
      applySplitPosition();
    });

    // Navigasi halaman PDF/teks
    els.btnPrevPage.addEventListener("click", () => {
      if (state.currentPage > 1) {
        state.currentPage -= 1;
        renderCurrentPage();
      }
    });

    els.btnNextPage.addEventListener("click", () => {
      if (state.currentPage < state.pageCount) {
        state.currentPage += 1;
        renderCurrentPage();
      }
    });

    // Ekspor & Cetak
    els.btnDownloadPng.addEventListener("click", downloadCurrentPng);
    els.btnDownloadPdf.addEventListener("click", downloadAllPdf);
    els.btnPrint.addEventListener("click", printAllPages);

    // Modal Panduan
    els.btnOpenGuide.addEventListener("click", openGuideModal);
    els.btnCloseGuide.addEventListener("click", closeGuideModal);
    els.btnGuideOk.addEventListener("click", closeGuideModal);
    els.guideModal.addEventListener("click", (e) => {
      if (e.target === els.guideModal) {
        closeGuideModal();
      }
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !els.guideModal.hidden) {
        closeGuideModal();
      }
    });
  }

  function switchSourceTab(tab) {
    const isFile = tab === "file";
    els.tabFile.classList.toggle("is-active", isFile);
    els.tabFile.setAttribute("aria-selected", String(isFile));
    els.panelFile.hidden = !isFile;

    els.tabText.classList.toggle("is-active", !isFile);
    els.tabText.setAttribute("aria-selected", String(!isFile));
    els.panelText.hidden = isFile;
  }

  function showStageState(which, message) {
    els.emptyState.hidden = which !== "empty";
    els.loadingState.hidden = which !== "loading";
    els.errorState.hidden = which !== "error";
    els.previewWrapper.hidden = which !== "preview";

    if (which === "loading" && message) {
      els.loadingText.textContent = message;
    }
    if (which === "error" && message) {
      els.errorMessage.textContent = message;
    }

    const hasDoc = which === "preview";
    els.btnDownloadPng.disabled = !hasDoc;
    els.btnDownloadPdf.disabled = !hasDoc;
    els.btnPrint.disabled = !hasDoc;
  }

  function showBanner(text, isWarn) {
    if (!text) {
      els.statusBanner.hidden = true;
      return;
    }
    els.statusBanner.textContent = text;
    els.statusBanner.classList.toggle("is-warn", Boolean(isWarn));
    els.statusBanner.hidden = false;
  }

  function scheduleReprocess() {
    if (!state.sourceType || state.isRawTestStrip) return;
    clearTimeout(renderTimer);
    renderTimer = setTimeout(() => {
      renderCurrentPage();
    }, 60);
  }

  async function handleFile(file) {
    showBanner("");
    state.isRawTestStrip = false;
    state.pageCache.clear();
    state.pdfDoc = null;

    const cleanName = file.name.replace(/\.[^.]+$/, "") || "dokumen";
    state.fileName = cleanName;
    els.fileName.textContent = file.name;
    els.fileMeta.hidden = false;

    const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
    const isImg = /^image\/(png|jpeg|jpg|webp|bmp)$/i.test(file.type) || /\.(png|jpe?g|webp|bmp)$/i.test(file.name);

    if (!isPdf && !isImg) {
      showStageState("error", "Format file belum didukung. Gunakan PDF, PNG, JPG, WebP, atau BMP.");
      return;
    }

    try {
      if (isPdf) {
        if (!window.pdfjsLib) {
          showStageState("error", "Pustaka pembaca PDF (PDF.js) gagal dimuat. Pastikan koneksi internet aktif saat membuka halaman.");
          return;
        }
        showStageState("loading", "Membaca file PDF...");
        const buffer = await file.arrayBuffer();
        const pdf = await window.pdfjsLib.getDocument({ data: buffer }).promise;
        state.sourceType = "pdf";
        state.pdfDoc = pdf;
        state.pageCount = pdf.numPages;
        state.currentPage = 1;
        await renderCurrentPage();
        showBanner(`PDF dimuat (${pdf.numPages} halaman). Siap dikonversi ke CMY dan dicetak.`, false);
      } else {
        showStageState("loading", "Membaca gambar...");
        const imgCanvas = await loadImageToCanvas(file);
        state.sourceType = "image";
        state.pageCount = 1;
        state.currentPage = 1;
        state.pageCache.set(1, imgCanvas);
        await renderCurrentPage();
        showBanner(`Gambar dimuat (${imgCanvas.width} x ${imgCanvas.height} px). Siap dicetak.`, false);
      }
    } catch (err) {
      console.error(err);
      showStageState("error", "File tidak dapat dibuka atau rusak. Coba unggah ulang dokumen lain.");
    }
  }

  function loadImageToCanvas(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        // Batasi sisi terpanjang ke 2400px agar pemrosesan tetap cepat di browser
        const maxSide = 2400;
        let w = img.naturalWidth;
        let h = img.naturalHeight;
        if (Math.max(w, h) > maxSide) {
          const ratio = maxSide / Math.max(w, h);
          w = Math.round(w * ratio);
          h = Math.round(h * ratio);
        }
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url);
        resolve(canvas);
      };
      img.onerror = (err) => {
        URL.revokeObjectURL(url);
        reject(err);
      };
      img.src = url;
    });
  }

  function handleQuickText() {
    const title = els.quickTextTitle.value;
    const body = els.quickTextBody.value;
    const sizePt = Number(els.quickTextSize.value) || 12;

    if (!title.trim() && !body.trim()) {
      showBanner("Ketik atau tempel teks terlebih dahulu sebelum menerapkan ke pratinjau.", true);
      els.quickTextBody.focus();
      return;
    }

    state.isRawTestStrip = false;
    state.sourceType = "text";
    state.fileName = (title.trim() || "dokumen-teks").replace(/[^\w-]+/g, "-").toLowerCase();
    state.pdfDoc = null;
    state.pageCache.clear();

    const canvases = Engine.renderTextToCanvases(title, body, sizePt, state.paperSize);
    canvases.forEach((c, idx) => state.pageCache.set(idx + 1, c));
    state.pageCount = canvases.length;
    state.currentPage = 1;

    renderCurrentPage();
    showBanner(`Teks siap dicetak (${canvases.length} halaman) dengan warna CMY terpilih.`, false);
  }

  function loadTestStrip() {
    state.sourceType = "test-strip";
    state.isRawTestStrip = true;
    state.fileName = "lembar-uji-cmy-epson-l3250";
    state.pdfDoc = null;
    state.pageCache.clear();

    const testCanvas = Engine.createTestStripCanvas();
    state.pageCache.set(1, testCanvas);
    state.pageCount = 1;
    state.currentPage = 1;

    // Paksa tampilan hasil langsung agar lembar uji tidak terpotong split
    state.viewMode = "converted";
    els.modeBtns.forEach((b) => b.classList.toggle("is-active", b.dataset.mode === "converted"));

    renderCurrentPage();
    showBanner(
      "Lembar Uji Warna dimuat. Klik Cetak Sekarang untuk menguji preset warna mana yang paling pekat di Epson L3250 Anda.",
      false
    );
  }

  async function getSourcePageCanvas(pageNum) {
    if (state.pageCache.has(pageNum)) {
      return state.pageCache.get(pageNum);
    }
    if (state.sourceType === "pdf" && state.pdfDoc) {
      const page = await state.pdfDoc.getPage(pageNum);
      // Skala 2.0 memberi resolusi tajam ~144-150 DPI untuk teks A4
      const viewport = page.getViewport({ scale: 2.0 });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport }).promise;
      state.pageCache.set(pageNum, canvas);
      return canvas;
    }
    return null;
  }

  function processSourceCanvas(sourceCanvas) {
    if (state.isRawTestStrip) {
      return sourceCanvas;
    }
    const outCanvas = document.createElement("canvas");
    outCanvas.width = sourceCanvas.width;
    outCanvas.height = sourceCanvas.height;
    const srcCtx = sourceCanvas.getContext("2d", { willReadFrequently: true });
    const outCtx = outCanvas.getContext("2d");
    const srcData = srcCtx.getImageData(0, 0, sourceCanvas.width, sourceCanvas.height);

    const convertedData = Engine.convertImageDataToCMY(srcData, {
      c: state.c,
      m: state.m,
      y: state.y,
      gamma: state.gamma,
      chromaThreshold: state.chromaThreshold,
      cleanBackground: state.cleanBackground
    });
    outCtx.putImageData(convertedData, 0, 0);
    return outCanvas;
  }

  async function renderCurrentPage() {
    if (!state.sourceType) return;

    try {
      if (!state.pageCache.has(state.currentPage)) {
        showStageState("loading", `Merender halaman ${state.currentPage} dari ${state.pageCount}...`);
      }

      const srcCanvas = await getSourcePageCanvas(state.currentPage);
      if (!srcCanvas) return;

      const w = srcCanvas.width;
      const h = srcCanvas.height;

      els.canvasOutput.width = w;
      els.canvasOutput.height = h;
      els.canvasOriginal.width = w;
      els.canvasOriginal.height = h;

      const outCtx = els.canvasOutput.getContext("2d");
      const origCtx = els.canvasOriginal.getContext("2d");

      const convertedCanvas = processSourceCanvas(srcCanvas);

      if (state.viewMode === "original") {
        outCtx.drawImage(srcCanvas, 0, 0);
        toggleSplitUI(false);
        els.simCaption.hidden = true;
      } else if (state.viewMode === "converted") {
        outCtx.drawImage(convertedCanvas, 0, 0);
        toggleSplitUI(false);
        els.simCaption.hidden = true;
      } else if (state.viewMode === "split") {
        outCtx.drawImage(convertedCanvas, 0, 0);
        origCtx.drawImage(srcCanvas, 0, 0);
        toggleSplitUI(true);
        applySplitPosition();
        els.simCaption.hidden = true;
      } else if (state.viewMode === "sim-k-broken") {
        // Kiri: simulasi dokumen asli di printer K rusak. Kanan: simulasi hasil CMY di printer K rusak.
        const srcData = srcCanvas.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, w, h);
        const convData = convertedCanvas.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, w, h);

        origCtx.putImageData(Engine.simulateBrokenBlackPrint(srcData), 0, 0);
        outCtx.putImageData(Engine.simulateBrokenBlackPrint(convData), 0, 0);

        toggleSplitUI(true);
        applySplitPosition();
        els.simCaption.hidden = false;
      }

      updatePageNavUI();
      showStageState("preview");
    } catch (err) {
      console.error(err);
      showStageState("error", "Gagal merender halaman dokumen.");
    }
  }

  function toggleSplitUI(visible) {
    els.splitOverlay.hidden = !visible;
    els.splitDivider.hidden = !visible;
    els.splitControlRow.hidden = !visible;
  }

  function applySplitPosition() {
    const pct = state.splitPercent;
    els.splitOverlay.style.clipPath = `inset(0 ${100 - pct}% 0 0)`;
    els.splitDivider.style.left = pct + "%";
  }

  function updatePageNavUI() {
    const multi = state.pageCount > 1;
    els.pageNav.hidden = !multi;
    if (multi) {
      els.pageIndicator.textContent = `Hal ${state.currentPage} / ${state.pageCount}`;
      els.btnPrevPage.disabled = state.currentPage <= 1;
      els.btnNextPage.disabled = state.currentPage >= state.pageCount;
    }
  }

  async function downloadCurrentPng() {
    if (!state.sourceType) return;
    const srcCanvas = await getSourcePageCanvas(state.currentPage);
    const processed = processSourceCanvas(srcCanvas);
    const link = document.createElement("a");
    link.download = `${state.fileName}-cmy-hal${state.currentPage}.png`;
    link.href = processed.toDataURL("image/png");
    link.click();
    showBanner(`Halaman ${state.currentPage} berhasil disimpan sebagai PNG.`, false);
  }

  async function downloadAllPdf() {
    if (!state.sourceType) return;
    if (!window.jspdf || !window.jspdf.jsPDF) {
      showBanner("Pustaka pembuat PDF (jsPDF) belum siap. Gunakan tombol Cetak Sekarang lalu pilih Save as PDF.", true);
      return;
    }

    const paper = Engine.PAPER_SIZES_MM[state.paperSize] || Engine.PAPER_SIZES_MM.a4;
    showStageState("loading", "Menyiapkan file PDF hasil konversi CMY...");

    try {
      const { jsPDF } = window.jspdf;
      let doc = null;

      for (let p = 1; p <= state.pageCount; p++) {
        els.loadingText.textContent = `Memproses halaman ${p} dari ${state.pageCount} ke PDF...`;
        const src = await getSourcePageCanvas(p);
        const processed = processSourceCanvas(src);

        const isLandscape = processed.width > processed.height;
        const pageW = isLandscape ? paper.height : paper.width;
        const pageH = isLandscape ? paper.width : paper.height;

        if (!doc) {
          doc = new jsPDF({
            orientation: isLandscape ? "landscape" : "portrait",
            unit: "mm",
            format: [pageW, pageH]
          });
        } else {
          doc.addPage([pageW, pageH], isLandscape ? "landscape" : "portrait");
        }

        // Hitung skala proporsional agar tidak terpotong
        const ratio = Math.min(pageW / processed.width, pageH / processed.height);
        const drawW = processed.width * ratio;
        const drawH = processed.height * ratio;
        const offsetX = (pageW - drawW) / 2;
        const offsetY = (pageH - drawH) / 2;

        const imgData = processed.toDataURL("image/jpeg", 0.94);
        doc.addImage(imgData, "JPEG", offsetX, offsetY, drawW, drawH);
      }

      doc.save(`${state.fileName}-cmy.pdf`);
      showStageState("preview");
      showBanner(`PDF hasil konversi (${state.pageCount} halaman) berhasil diunduh.`, false);
    } catch (err) {
      console.error(err);
      showStageState("preview");
      showBanner("Gagal mengekspor PDF. Anda tetap dapat memakai tombol Cetak Sekarang.", true);
    }
  }

  async function printAllPages() {
    if (!state.sourceType) return;

    showStageState("loading", "Menyiapkan halaman cetak...");
    els.printArea.innerHTML = "";

    try {
      const imgPromises = [];

      for (let p = 1; p <= state.pageCount; p++) {
        els.loadingText.textContent = `Menyiapkan halaman ${p} dari ${state.pageCount} untuk dicetak...`;
        const src = await getSourcePageCanvas(p);
        const processed = processSourceCanvas(src);
        const dataUrl = processed.toDataURL("image/png");

        const pageDiv = document.createElement("div");
        pageDiv.className = "print-page";
        const img = document.createElement("img");
        img.src = dataUrl;
        img.alt = `Halaman cetak ${p}`;
        pageDiv.appendChild(img);
        els.printArea.appendChild(pageDiv);

        imgPromises.push(
          img.decode ? img.decode().catch(() => {}) : Promise.resolve()
        );
      }

      await Promise.all(imgPromises);
      showStageState("preview");

      // Beri jeda singkat agar DOM selesai memperbarui sebelum dialog cetak muncul
      setTimeout(() => {
        window.print();
      }, 100);
    } catch (err) {
      console.error(err);
      showStageState("preview");
      showBanner("Gagal menyiapkan halaman cetak.", true);
    }
  }

  function openGuideModal() {
    lastFocusedBeforeModal = document.activeElement;
    els.guideModal.hidden = false;
    els.btnCloseGuide.focus();
  }

  function closeGuideModal() {
    els.guideModal.hidden = true;
    if (lastFocusedBeforeModal && typeof lastFocusedBeforeModal.focus === "function") {
      lastFocusedBeforeModal.focus();
    }
  }

  init();
})();
