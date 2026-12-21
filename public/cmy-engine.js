(function (global) {
  "use strict";

  const PRESETS = [
    {
      id: "navy-dark",
      name: "Navy Gelap (Rekomendasi HVS)",
      desc: "Paling aman untuk teks di kertas HVS biasa, sangat dekat dengan hitam.",
      c: 93,
      m: 84,
      y: 63
    },
    {
      id: "espresso",
      name: "Cokelat Espresso",
      desc: "Dominan Magenta & Yellow, hangat dan tegas untuk dokumen bacaan.",
      c: 76,
      m: 88,
      y: 92
    },
    {
      id: "plum",
      name: "Ungu Gelap",
      desc: "Dominan Cyan & Magenta, kontras tinggi di kertas putih.",
      c: 82,
      m: 94,
      y: 75
    },
    {
      id: "pine",
      name: "Hijau Botol",
      desc: "Dominan Cyan & Yellow, cocok untuk tabel atau catatan.",
      c: 95,
      m: 80,
      y: 85
    },
    {
      id: "cmy-composite",
      name: "Hitam Komposit (Mode Matte/Photo)",
      desc: "Paling mendekati hitam murni. Gunakan Paper Type: Epson Matte / Photo.",
      c: 92,
      m: 89,
      y: 84
    },
    {
      id: "navy-safe",
      name: "Biru Tinta (Anti-GCR Maksimal)",
      desc: "Jika warna lain masih pudar di Plain Paper, ini paling kebal terhadap tinta K mati.",
      c: 90,
      m: 76,
      y: 44
    }
  ];

  const PAPER_SIZES_MM = {
    a4: { width: 210, height: 297, label: "A4" },
    f4: { width: 215, height: 330, label: "F4" },
    letter: { width: 216, height: 279, label: "Letter" }
  };

  function clamp(val, min, max) {
    return val < min ? min : val > max ? max : val;
  }

  function cmyToRgb(c, m, y) {
    const r = Math.round(255 * (1 - clamp(c, 0, 100) / 100));
    const g = Math.round(255 * (1 - clamp(m, 0, 100) / 100));
    const b = Math.round(255 * (1 - clamp(y, 0, 100) / 100));
    return { r, g, b };
  }

  function rgbToHex(r, g, b) {
    const toHex = (n) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, "0").toUpperCase();
    return "#" + toHex(r) + toHex(g) + toHex(b);
  }

  function cmyToHex(c, m, y) {
    const { r, g, b } = cmyToRgb(c, m, y);
    return rgbToHex(r, g, b);
  }

  /**
   * Mengonversi piksel hitam dan abu-abu netral pada ImageData ke warna gelap CMY.
   * Warna kromatik (misal stempel merah, stabilo kuning, logo biru) tetap dipertahankan.
   */
  function convertImageDataToCMY(sourceImageData, options) {
    const {
      c = 93,
      m = 84,
      y = 63,
      gamma = 1.1,
      chromaThreshold = 0.18,
      cleanBackground = true
    } = options;

    const target = cmyToRgb(c, m, y);
    const src = sourceImageData.data;
    const out = new ImageData(sourceImageData.width, sourceImageData.height);
    const dst = out.data;

    const feather = 0.14;
    const inv255 = 1 / 255;

    for (let i = 0; i < src.length; i += 4) {
      const r = src[i];
      const g = src[i + 1];
      const b = src[i + 2];
      const a = src[i + 3];

      // Jika transparan, ratakan ke putih kertas
      if (a === 0) {
        dst[i] = 255;
        dst[i + 1] = 255;
        dst[i + 2] = 255;
        dst[i + 3] = 255;
        continue;
      }

      // Komposit terhadap kertas putih jika ada alpha parsial
      const alpha = a * inv255;
      const cr = r * alpha + 255 * (1 - alpha);
      const cg = g * alpha + 255 * (1 - alpha);
      const cb = b * alpha + 255 * (1 - alpha);

      const maxC = cr > cg ? (cr > cb ? cr : cb) : (cg > cb ? cg : cb);
      const minC = cr < cg ? (cr < cb ? cr : cb) : (cg < cb ? cg : cb);
      const chroma = (maxC - minC) * inv255;
      const lum = (0.299 * cr + 0.587 * cg + 0.114 * cb) * inv255;

      // Bersihkan latar belakang scan yang sangat terang/kusam ke putih bersih
      if (cleanBackground && lum > 0.945 && chroma < 0.08) {
        dst[i] = 255;
        dst[i + 1] = 255;
        dst[i + 2] = 255;
        dst[i + 3] = 255;
        continue;
      }

      // Hitung bobot konversi berdasarkan kenetralan warna (chroma rendah = hitam/abu-abu)
      let weight = 0;
      if (chroma <= chromaThreshold) {
        weight = 1;
      } else if (chroma < chromaThreshold + feather) {
        weight = 1 - (chroma - chromaThreshold) / feather;
      }

      if (weight <= 0) {
        dst[i] = cr;
        dst[i + 1] = cg;
        dst[i + 2] = cb;
        dst[i + 3] = 255;
        continue;
      }

      // Kurva kegelapan halus agar anti-aliasing tepi huruf tetap tajam
      let darkness = clamp(1 - lum, 0, 1);
      if (gamma !== 1 && darkness > 0 && darkness < 1) {
        darkness = Math.pow(darkness, 1 / gamma);
      }

      const mappedR = 255 - darkness * (255 - target.r);
      const mappedG = 255 - darkness * (255 - target.g);
      const mappedB = 255 - darkness * (255 - target.b);

      dst[i] = cr + (mappedR - cr) * weight;
      dst[i + 1] = cg + (mappedG - cg) * weight;
      dst[i + 2] = cb + (mappedB - cb) * weight;
      dst[i + 3] = 255;
    }

    return out;
  }

  /**
   * Simulasi perkiraan hasil cetak jika tinta Hitam (K) rusak total pada mode Plain Paper.
   * Driver menghapus komponen abu-abu netral (K = min(C,M,Y)) ke nozzle K yang buntu,
   * sehingga hanya komponen warna murni (C-K, M-K, Y-K) yang tercetak.
   */
  function simulateBrokenBlackPrint(sourceImageData) {
    const src = sourceImageData.data;
    const out = new ImageData(sourceImageData.width, sourceImageData.height);
    const dst = out.data;
    const inv255 = 1 / 255;

    for (let i = 0; i < src.length; i += 4) {
      const c = 1 - src[i] * inv255;
      const m = 1 - src[i + 1] * inv255;
      const y = 1 - src[i + 2] * inv255;

      // Driver Plain Paper mengganti mayoritas komponen netral (GCR) dengan tinta K
      const neutral = Math.min(c, m, y);
      const maxCmy = Math.max(c, m, y);
      const chroma = maxCmy - neutral;

      // Semakin netral pikselnya, semakin agresif driver mengalihkannya ke K (yang rusak)
      const gcrRatio = chroma < 0.06 ? 0.92 : Math.max(0.25, 0.78 - chroma * 1.4);
      const kRemoved = neutral * gcrRatio;

      const remC = clamp(c - kRemoved, 0, 1);
      const remM = clamp(m - kRemoved, 0, 1);
      const remY = clamp(y - kRemoved, 0, 1);

      dst[i] = Math.round(255 * (1 - remC));
      dst[i + 1] = Math.round(255 * (1 - remM));
      dst[i + 2] = Math.round(255 * (1 - remY));
      dst[i + 3] = 255;
    }

    return out;
  }

  /**
   * Membuat canvas Lembar Uji Warna (1 halaman A4) untuk menguji preset mana
   * yang paling pekat dan terbaca di printer Epson L3250 pengguna.
   */
  function createTestStripCanvas() {
    const canvas = document.createElement("canvas");
    canvas.width = 1240;
    canvas.height = 1754;
    const ctx = canvas.getContext("2d");

    // Latar kertas putih
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Header
    ctx.fillStyle = "#12295E";
    ctx.font = "bold 36px 'Segoe UI', Arial, sans-serif";
    ctx.fillText("LEMBAR UJI CETAK CMY (EPSON L3250 - TINTA K RUSAK)", 80, 100);

    ctx.fillStyle = "#334155";
    ctx.font = "22px 'Segoe UI', Arial, sans-serif";
    ctx.fillText("Cetak halaman ini dengan warna aktif (Color). Pilih kotak dengan teks paling pekat dan jelas.", 80, 142);

    // Garis pemisah CMY
    ctx.fillStyle = "#0086C9";
    ctx.fillRect(80, 166, 360, 6);
    ctx.fillStyle = "#C4006D";
    ctx.fillRect(440, 166, 360, 6);
    ctx.fillStyle = "#B38600";
    ctx.fillRect(800, 166, 360, 6);

    const rows = [
      {
        label: "KONTROL: Hitam Murni (#000000)",
        sub: "Jika tinta K rusak total, baris ini akan hilang, kosong, atau bergaris pudar.",
        hex: "#000000",
        cmyText: "C:0%  M:0%  Y:0%  K:100%"
      },
      ...PRESETS.map((p) => ({
        label: "PRESET: " + p.name,
        sub: p.desc,
        hex: cmyToHex(p.c, p.m, p.y),
        cmyText: `C:${p.c}%  M:${p.m}%  Y:${p.y}%  (TAC ${p.c + p.m + p.y}%)`
      }))
    ];

    let yPos = 220;
    const rowHeight = 195;

    rows.forEach((row) => {
      // Kotak border ringan
      ctx.strokeStyle = "#CBD5E1";
      ctx.lineWidth = 2;
      ctx.strokeRect(80, yPos, 1080, rowHeight - 20);

      // Swatch warna solid
      ctx.fillStyle = row.hex;
      ctx.fillRect(104, yPos + 22, 130, 130);

      // Teks judul & kode
      ctx.fillStyle = row.hex;
      ctx.font = "bold 26px 'Segoe UI', Arial, sans-serif";
      ctx.fillText(row.label, 260, yPos + 52);

      ctx.font = "20px Consolas, monospace";
      ctx.fillText(row.hex + "   |   " + row.cmyText, 260, yPos + 84);

      // Contoh teks dokumen ukuran bacaan normal (12pt & 10pt setara 150 DPI)
      ctx.font = "24px 'Segoe UI', Arial, sans-serif";
      ctx.fillText("Contoh Teks 12pt: Printer Epson L3250 mencetak dokumen tanpa tinta hitam (K).", 260, yPos + 122);

      ctx.font = "19px 'Segoe UI', Arial, sans-serif";
      ctx.fillText("Contoh Teks 10pt: 0123456789 - Rp 150.000,- | " + row.sub, 260, yPos + 152);

      yPos += rowHeight;
    });

    // Catatan kaki
    ctx.fillStyle = "#12295E";
    ctx.font = "bold 20px 'Segoe UI', Arial, sans-serif";
    ctx.fillText("Tips: Untuk hasil paling hitam, atur Paper Type = Epson Matte / Photo Paper Glossy & Quality = High.", 80, 1680);

    return canvas;
  }

  /**
   * Merender teks polos yang diketik pengguna menjadi satu atau beberapa canvas halaman siap cetak.
   */
  function renderTextToCanvases(title, body, fontSizePt, paperKey) {
    const paper = PAPER_SIZES_MM[paperKey] || PAPER_SIZES_MM.a4;
    // 150 DPI cukup tajam untuk cetak dokumen dan ringan di memori browser
    const pxPerMm = 150 / 25.4;
    const width = Math.round(paper.width * pxPerMm);
    const height = Math.round(paper.height * pxPerMm);
    const marginX = Math.round(20 * pxPerMm);
    const marginY = Math.round(20 * pxPerMm);
    const maxWidth = width - marginX * 2;

    const scalePtToPx = 150 / 72;
    const bodyPx = Math.round(fontSizePt * scalePtToPx);
    const lineHeight = Math.round(bodyPx * 1.5);
    const titlePx = Math.round((fontSizePt + 5) * scalePtToPx);

    const canvases = [];

    function newPage() {
      const c = document.createElement("canvas");
      c.width = width;
      c.height = height;
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = "#000000";
      ctx.textBaseline = "top";
      canvases.push(c);
      return ctx;
    }

    let ctx = newPage();
    let cursorY = marginY;

    if (title && title.trim()) {
      ctx.font = `bold ${titlePx}px 'Segoe UI', Arial, sans-serif`;
      const titleLines = wrapText(ctx, title.trim(), maxWidth);
      titleLines.forEach((line) => {
        ctx.fillText(line, marginX, cursorY);
        cursorY += Math.round(titlePx * 1.35);
      });
      cursorY += Math.round(bodyPx * 0.6);
    }

    ctx.font = `${bodyPx}px 'Segoe UI', Arial, sans-serif`;
    const paragraphs = (body || "").replace(/\r\n/g, "\n").split("\n");

    paragraphs.forEach((para) => {
      if (para.trim() === "") {
        cursorY += Math.round(lineHeight * 0.75);
        if (cursorY + lineHeight > height - marginY) {
          ctx = newPage();
          ctx.font = `${bodyPx}px 'Segoe UI', Arial, sans-serif`;
          cursorY = marginY;
        }
        return;
      }

      const lines = wrapText(ctx, para, maxWidth);
      lines.forEach((line) => {
        if (cursorY + lineHeight > height - marginY) {
          ctx = newPage();
          ctx.font = `${bodyPx}px 'Segoe UI', Arial, sans-serif`;
          cursorY = marginY;
        }
        ctx.fillText(line, marginX, cursorY);
        cursorY += lineHeight;
      });
    });

    return canvases;
  }

  function wrapText(ctx, text, maxWidth) {
    const words = text.split(/\s+/);
    const lines = [];
    let current = "";

    for (let i = 0; i < words.length; i++) {
      const word = words[i];
      const test = current ? current + " " + word : word;
      if (ctx.measureText(test).width <= maxWidth) {
        current = test;
      } else {
        if (current) lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
    return lines.length ? lines : [""];
  }

  global.CMYEngine = {
    PRESETS,
    PAPER_SIZES_MM,
    cmyToRgb,
    rgbToHex,
    cmyToHex,
    convertImageDataToCMY,
    simulateBrokenBlackPrint,
    createTestStripCanvas,
    renderTextToCanvases
  };
})(window);
