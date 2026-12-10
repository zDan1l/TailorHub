/* ============================================================
   TailorHub — Client-Side Vector PDF Report Generator
   Menghasilkan dokumen PDF A4 (PDF 1.4) langsung di browser
   tanpa ketergantungan CDN eksternal maupun dialog cetak.
   ============================================================ */
(function (global) {
  "use strict";

  var PAGE_W = 595.28;
  var PAGE_H = 841.89;
  var MARGIN_X = 40;
  var MARGIN_TOP = 42;
  var MARGIN_BOTTOM = 42;
  var CONTENT_W = PAGE_W - MARGIN_X * 2;

  var WINANSI_EXT = {
    0x20AC: 0x80, 0x201A: 0x82, 0x0192: 0x83, 0x201E: 0x84, 0x2026: 0x85,
    0x2020: 0x86, 0x2021: 0x87, 0x02C6: 0x88, 0x2030: 0x89, 0x0160: 0x8A,
    0x2039: 0x8B, 0x0152: 0x8C, 0x017D: 0x8E, 0x2018: 0x91, 0x2019: 0x92,
    0x201C: 0x93, 0x201D: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97,
    0x02DC: 0x98, 0x2122: 0x99, 0x0161: 0x9A, 0x203A: 0x9B, 0x0153: 0x9C,
    0x017E: 0x9E, 0x0178: 0x9F
  };

  function toWinAnsiBytes(str) {
    var s = String(str == null ? "" : str);
    var out = [];
    for (var i = 0; i < s.length; i++) {
      var code = s.charCodeAt(i);
      if (code === 0x0A || code === 0x0D || code === 0x09 || (code >= 0x20 && code <= 0x7E)) {
        out.push(code);
      } else if (code >= 0xA0 && code <= 0xFF) {
        out.push(code);
      } else if (WINANSI_EXT[code] !== undefined) {
        out.push(WINANSI_EXT[code]);
      } else {
        out.push(0x3F); // '?'
      }
    }
    return out;
  }

  function encodePdfText(str) {
    var bytes = toWinAnsiBytes(str);
    var res = "(";
    for (var i = 0; i < bytes.length; i++) {
      var b = bytes[i];
      if (b === 0x28 || b === 0x29 || b === 0x5C) {
        res += "\\" + String.fromCharCode(b);
      } else if (b < 0x20 || b > 0x7E) {
        var oct = b.toString(8);
        while (oct.length < 3) oct = "0" + oct;
        res += "\\" + oct;
      } else {
        res += String.fromCharCode(b);
      }
    }
    return res + ")";
  }

  function estimateCharWidth(ch, fontSize, isBold) {
    var base = 0.52;
    if ("ilIj.,:;|!'` ".indexOf(ch) > -1) base = 0.27;
    else if ("frt()[]{}-/".indexOf(ch) > -1) base = 0.34;
    else if ("mwMW@#%&".indexOf(ch) > -1) base = 0.78;
    else if (ch >= "A" && ch <= "Z") base = 0.64;
    else if (ch >= "0" && ch <= "9") base = 0.56;
    return base * fontSize * (isBold ? 1.06 : 1);
  }

  function estimateTextWidth(text, fontSize, isBold) {
    var s = String(text == null ? "" : text);
    var w = 0;
    for (var i = 0; i < s.length; i++) {
      w += estimateCharWidth(s[i], fontSize, isBold);
    }
    return w;
  }

  function wrapText(text, maxWidth, fontSize, isBold) {
    var raw = String(text == null ? "" : text).replace(/\s+/g, " ").trim();
    if (!raw) return ["-"];
    var words = raw.split(" ");
    var lines = [];
    var current = "";

    for (var i = 0; i < words.length; i++) {
      var word = words[i];
      var candidate = current ? current + " " + word : word;
      if (estimateTextWidth(candidate, fontSize, isBold) <= maxWidth) {
        current = candidate;
      } else {
        if (current) {
          lines.push(current);
          current = "";
        }
        if (estimateTextWidth(word, fontSize, isBold) <= maxWidth) {
          current = word;
        } else {
          // Break long single word
          var chunk = "";
          for (var j = 0; j < word.length; j++) {
            if (estimateTextWidth(chunk + word[j], fontSize, isBold) > maxWidth && chunk) {
              lines.push(chunk);
              chunk = word[j];
            } else {
              chunk += word[j];
            }
          }
          current = chunk;
        }
      }
    }
    if (current) lines.push(current);
    return lines.length ? lines : ["-"];
  }

  function fmtNum(n) {
    return Number(n).toFixed(2);
  }

  function rgbFill(rgb) {
    return rgb[0].toFixed(3) + " " + rgb[1].toFixed(3) + " " + rgb[2].toFixed(3) + " rg\n";
  }

  function rgbStroke(rgb) {
    return rgb[0].toFixed(3) + " " + rgb[1].toFixed(3) + " " + rgb[2].toFixed(3) + " RG\n";
  }

  var C_INK = [0.165, 0.141, 0.125];
  var C_DARK = [0.102, 0.090, 0.082];
  var C_MUTED = [0.40, 0.38, 0.36];
  var C_CLAY = [0.753, 0.329, 0.141];
  var C_GREEN = [0.118, 0.494, 0.204];
  var C_KPI_BG = [0.980, 0.973, 0.961];
  var C_HEAD_BG = [0.973, 0.965, 0.953];
  var C_BORDER = [0.898, 0.875, 0.847];

  function createDocBuilder() {
    var pages = [];
    var stream = "";

    function newPage() {
      if (stream) pages.push(stream);
      stream = "";
      return PAGE_H - MARGIN_TOP;
    }

    function drawText(text, x, y, size, fontKey, color) {
      stream += "BT\n";
      stream += "/" + fontKey + " " + fmtNum(size) + " Tf\n";
      stream += rgbFill(color || C_DARK);
      stream += "1 0 0 1 " + fmtNum(x) + " " + fmtNum(y) + " Tm\n";
      stream += encodePdfText(text) + " Tj\n";
      stream += "ET\n";
    }

    function drawTextRight(text, rightX, y, size, fontKey, color) {
      var w = estimateTextWidth(text, size, fontKey === "F2");
      drawText(text, rightX - w, y, size, fontKey, color);
    }

    function drawTextCenter(text, centerX, y, size, fontKey, color) {
      var w = estimateTextWidth(text, size, fontKey === "F2");
      drawText(text, centerX - w / 2, y, size, fontKey, color);
    }

    function drawRect(x, yBottom, w, h, fillColor, strokeColor, lineWidth) {
      stream += "q\n";
      if (lineWidth) stream += fmtNum(lineWidth) + " w\n";
      if (fillColor) stream += rgbFill(fillColor);
      if (strokeColor) stream += rgbStroke(strokeColor);
      stream += fmtNum(x) + " " + fmtNum(yBottom) + " " + fmtNum(w) + " " + fmtNum(h) + " re ";
      if (fillColor && strokeColor) stream += "B\n";
      else if (fillColor) stream += "f\n";
      else stream += "S\n";
      stream += "Q\n";
    }

    function drawLine(x1, y1, x2, y2, strokeColor, lineWidth) {
      stream += "q\n";
      stream += fmtNum(lineWidth || 0.75) + " w\n";
      stream += rgbStroke(strokeColor || C_BORDER);
      stream += fmtNum(x1) + " " + fmtNum(y1) + " m " + fmtNum(x2) + " " + fmtNum(y2) + " l S\n";
      stream += "Q\n";
    }

    function finalizePages() {
      if (stream) {
        pages.push(stream);
        stream = "";
      }
      var total = pages.length;
      for (var i = 0; i < total; i++) {
        var footer = "Halaman " + (i + 1) + " dari " + total;
        var w = estimateTextWidth(footer, 8, false);
        pages[i] +=
          "BT\n/F1 8 Tf\n" +
          rgbFill(C_MUTED) +
          "1 0 0 1 " + fmtNum(PAGE_W - MARGIN_X - w) + " " + fmtNum(24) + " Tm\n" +
          encodePdfText(footer) + " Tj\nET\n";
      }
      return pages;
    }

    return {
      newPage: newPage,
      drawText: drawText,
      drawTextRight: drawTextRight,
      drawTextCenter: drawTextCenter,
      drawRect: drawRect,
      drawLine: drawLine,
      finalizePages: finalizePages
    };
  }

  function computeColWidths(columns, rows) {
    var count = columns.length;
    var weights = new Array(count);
    for (var c = 0; c < count; c++) {
      var maxLen = String(columns[c] || "").length;
      for (var r = 0; r < Math.min(rows.length, 30); r++) {
        var cellLen = String((rows[r] && rows[r][c]) || "").length;
        if (cellLen > maxLen) maxLen = cellLen;
      }
      // Beri ruang lebih proporsional untuk kolom teks panjang vs kolom nomor pendek
      weights[c] = c === 0 && maxLen <= 4 ? 4 : Math.max(7, Math.min(maxLen, 32));
    }
    var sum = 0;
    for (var i = 0; i < count; i++) sum += weights[i];
    var widths = new Array(count);
    for (var j = 0; j < count; j++) {
      widths[j] = (weights[j] / sum) * CONTENT_W;
    }
    return widths;
  }

  function buildPdfBytes(pageStreams) {
    var objects = [];
    // 1: Catalog, 2: Pages, 3: Helvetica, 4: Helvetica-Bold
    objects.push("<< /Type /Catalog /Pages 2 0 R >>");

    var kidsRefs = [];
    var pageStartObj = 5;
    for (var i = 0; i < pageStreams.length; i++) {
      kidsRefs.push((pageStartObj + i * 2) + " 0 R");
    }
    objects.push("<< /Type /Pages /Kids [ " + kidsRefs.join(" ") + " ] /Count " + pageStreams.length + " >>");
    objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
    objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");

    for (var p = 0; p < pageStreams.length; p++) {
      var contentObjId = pageStartObj + p * 2 + 1;
      var pageObj =
        "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " +
        fmtNum(PAGE_W) + " " + fmtNum(PAGE_H) +
        "] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents " +
        contentObjId + " 0 R >>";
      var streamStr = pageStreams[p];
      var streamObj = "<< /Length " + streamStr.length + " >>\nstream\n" + streamStr + "endstream";
      objects.push(pageObj);
      objects.push(streamObj);
    }

    var parts = ["%PDF-1.4\n"];
    var offset = parts[0].length;
    var offsets = [0];

    for (var k = 0; k < objects.length; k++) {
      offsets.push(offset);
      var chunk = (k + 1) + " 0 obj\n" + objects[k] + "\nendobj\n";
      parts.push(chunk);
      offset += chunk.length;
    }

    var xrefOffset = offset;
    var xref = "xref\n0 " + (objects.length + 1) + "\n";
    xref += "0000000000 65535 f \n";
    for (var m = 1; m < offsets.length; m++) {
      var offStr = String(offsets[m]);
      while (offStr.length < 10) offStr = "0" + offStr;
      xref += offStr + " 00000 n \n";
    }
    xref += "trailer\n<< /Size " + (objects.length + 1) + " /Root 1 0 R >>\n";
    xref += "startxref\n" + xrefOffset + "\n%%EOF";
    parts.push(xref);

    var fullStr = parts.join("");
    var bytes = new Uint8Array(fullStr.length);
    for (var b = 0; b < fullStr.length; b++) {
      bytes[b] = fullStr.charCodeAt(b) & 0xFF;
    }
    return bytes;
  }

  function generate(report, opts) {
    opts = opts || {};
    var includeHeader = opts.includeHeader !== false;
    var includeSignatures = opts.includeSignatures !== false;

    var doc = createDocBuilder();
    var y = doc.newPage();

    // 1. Kop Surat (jika dicentang)
    if (includeHeader) {
      var brandText = report.brandTitle || "TailorHub - JAHIT LESTARI";
      var brandSub = report.brandSubtitle || "Manajemen Operasional & Produksi Jahit";
      doc.drawText(brandText, MARGIN_X, y - 12, 14, "F2", C_INK);
      doc.drawText(brandSub, MARGIN_X, y - 26, 8.5, "F1", C_MUTED);

      doc.drawTextRight("No. Dokumen: " + (report.docNumber || "-"), PAGE_W - MARGIN_X, y - 10, 8.5, "F1", C_MUTED);
      doc.drawTextRight("Tanggal Cetak: " + (report.printDate || "-"), PAGE_W - MARGIN_X, y - 22, 8.5, "F1", C_MUTED);

      y -= 36;
      doc.drawLine(MARGIN_X, y, PAGE_W - MARGIN_X, y, C_INK, 1.5);
      y -= 22;
    } else {
      y -= 4;
    }

    // 2. Judul & Periode
    var centerX = PAGE_W / 2;
    var titleLines = wrapText(report.title || "LAPORAN TAILORHUB", CONTENT_W, 13, true);
    for (var t = 0; t < titleLines.length; t++) {
      doc.drawTextCenter(titleLines[t], centerX, y - 10, 13, "F2", C_INK);
      y -= 17;
    }
    doc.drawTextCenter(report.periodLabel || "", centerX, y - 4, 9, "F1", C_MUTED);
    y -= 20;

    // 3. Ringkasan Eksekutif (3 KPI)
    var kpis = Array.isArray(report.kpis) ? report.kpis : [];
    if (kpis.length) {
      var boxH = 44;
      doc.drawRect(MARGIN_X, y - boxH, CONTENT_W, boxH, C_KPI_BG, C_BORDER, 0.75);
      var segW = CONTENT_W / kpis.length;
      for (var i = 0; i < kpis.length; i++) {
        var cx = MARGIN_X + segW * i + segW / 2;
        var kpiColor = kpis[i].tone === "green" ? C_GREEN : kpis[i].tone === "clay" ? C_CLAY : C_DARK;
        doc.drawTextCenter(String(kpis[i].label || "").toUpperCase(), cx, y - 15, 7, "F2", C_MUTED);
        doc.drawTextCenter(String(kpis[i].value || "-"), cx, y - 32, 11, "F2", kpiColor);
      }
      y -= boxH + 18;
    }

    // 4. Tabel Data
    var columns = report.columns || [];
    var rows = report.rows && report.rows.length ? report.rows : [columns.map(function (_, idx) {
      return idx === 0 ? "-" : (idx === 2 ? "Tidak ada data pada periode ini" : "-");
    })];
    var colWidths = computeColWidths(columns, rows);
    var cellPadX = 6;
    var fontSize = 8.5;
    var lineH = 11.5;

    function drawTableHeader() {
      var headerLines = [];
      var maxHeaderLines = 1;
      for (var c = 0; c < columns.length; c++) {
        var lines = wrapText(columns[c], Math.max(20, colWidths[c] - cellPadX * 2), fontSize, true);
        headerLines.push(lines);
        if (lines.length > maxHeaderLines) maxHeaderLines = lines.length;
      }
      var rowH = maxHeaderLines * lineH + 10;
      doc.drawRect(MARGIN_X, y - rowH, CONTENT_W, rowH, C_HEAD_BG, null, 0);
      doc.drawLine(MARGIN_X, y - rowH, PAGE_W - MARGIN_X, y - rowH, C_INK, 1.1);

      var curX = MARGIN_X;
      for (var c2 = 0; c2 < columns.length; c2++) {
        var hLines = headerLines[c2];
        for (var hl = 0; hl < hLines.length; hl++) {
          doc.drawText(hLines[hl], curX + cellPadX, y - 12 - hl * lineH, fontSize, "F2", C_INK);
        }
        curX += colWidths[c2];
      }
      y -= rowH;
    }

    drawTableHeader();

    for (var r = 0; r < rows.length; r++) {
      var row = rows[r] || [];
      var wrappedCells = [];
      var maxLines = 1;
      for (var c = 0; c < columns.length; c++) {
        var cellLines = wrapText(row[c], Math.max(20, colWidths[c] - cellPadX * 2), fontSize, c === 1);
        wrappedCells.push(cellLines);
        if (cellLines.length > maxLines) maxLines = cellLines.length;
      }
      var rowH = maxLines * lineH + 9;

      if (y - rowH < MARGIN_BOTTOM + 16) {
        y = doc.newPage();
        drawTableHeader();
      }

      var curX = MARGIN_X;
      for (var c3 = 0; c3 < columns.length; c3++) {
        var cLines = wrappedCells[c3];
        var fontKey = c3 === 1 ? "F2" : "F1";
        for (var l = 0; l < cLines.length; l++) {
          doc.drawText(cLines[l], curX + cellPadX, y - 12 - l * lineH, fontSize, fontKey, C_DARK);
        }
        curX += colWidths[c3];
      }
      doc.drawLine(MARGIN_X, y - rowH, PAGE_W - MARGIN_X, y - rowH, C_BORDER, 0.5);
      y -= rowH;
    }

    // 5. Catatan Kaki & Tanda Tangan
    var neededFooterH = includeSignatures ? 125 : 40;
    if (y - neededFooterH < MARGIN_BOTTOM) {
      y = doc.newPage();
    }

    y -= 14;
    var noteLines = wrapText(
      report.footerNote || "* Dokumen ini dibuat otomatis melalui sistem manajemen operasional TailorHub.",
      CONTENT_W,
      7.5,
      false
    );
    for (var nl = 0; nl < noteLines.length; nl++) {
      doc.drawText(noteLines[nl], MARGIN_X, y, 7.5, "F1", C_MUTED);
      y -= 10;
    }

    if (includeSignatures) {
      y -= 14;
      var leftBoxCenter = MARGIN_X + 75;
      var rightBoxCenter = PAGE_W - MARGIN_X - 75;

      doc.drawTextCenter(report.sigLeftLabel || "Diverifikasi Admin:", leftBoxCenter, y, 8, "F1", C_DARK);
      doc.drawTextCenter(report.sigRightLabel || "Disahkan Pemilik:", rightBoxCenter, y, 8, "F1", C_DARK);

      var lineY = y - 44;
      doc.drawLine(leftBoxCenter - 65, lineY, leftBoxCenter + 65, lineY, C_INK, 0.8);
      doc.drawLine(rightBoxCenter - 65, lineY, rightBoxCenter + 65, lineY, C_INK, 0.8);

      doc.drawTextCenter(report.sigLeftName || "Staff Operasional", leftBoxCenter, lineY - 12, 8.5, "F2", C_DARK);
      doc.drawTextCenter(report.sigRightName || "Pemilik Usaha", rightBoxCenter, lineY - 12, 8.5, "F2", C_DARK);
    }

    var pageStreams = doc.finalizePages();
    var bytes = buildPdfBytes(pageStreams);
    return new Blob([bytes], { type: "application/pdf" });
  }

  function download(report, opts) {
    var blob = generate(report, opts);
    var url = URL.createObjectURL(blob);
    var link = document.createElement("a");
    link.href = url;
    link.download = (opts && opts.fileName) || "TailorHub-Laporan.pdf";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    return blob;
  }

  global.THPdfReport = {
    generate: generate,
    download: download
  };
})(window);
