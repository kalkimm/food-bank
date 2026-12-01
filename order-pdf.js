/* Makes a one-page PDF for a single order (A4), in the browser.
   Needs the jsPDF library and pdf-logo.js to be loaded first.

   To change the heading text on the PDF, edit the ORG block below. */
(function () {
  'use strict';

  const ORG = {
    title: 'Order Slip',
    name: 'FOOD BANK UiTMCS KAMPUS 2',
    unit: 'UNIT KEBAJIKAN PELAJAR, BHEP UiTMCS KS2',
    note: 'Kelulusan permohonan pelajar akan dimaklumkan melalui whatsApp. Harap maklum dan terima kasih.'
  };

  const TZ = 'Asia/Kuala_Lumpur';

  // The built-in PDF fonts only cover Western letters. Anything else becomes a plain letter or "?".
  function safe(value) {
    return String(value === null || value === undefined ? '' : value)
      .normalize('NFC')
      .replace(/[‘’]/g, "'")
      .replace(/[“”]/g, '"')
      .replace(/[–—]/g, '-')
      .replace(/[^\x00-\xFF]/g, (ch) => {
        const base = ch.normalize('NFD').replace(/[̀-ͯ]/g, '');
        return /^[\x20-\x7E]$/.test(base) ? base : '?';
      });
  }

  function formatTime(iso) {
    try {
      return new Intl.DateTimeFormat('en-MY', {
        dateStyle: 'medium', timeStyle: 'short', timeZone: TZ
      }).format(new Date(iso)).replace(/\b(am|pm)\b/i, (m) => m.toUpperCase());
    } catch (e) {
      return String(iso);
    }
  }

  function slug(text) {
    return safe(text).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  }

  function download(order, ctx) {
    const lib = window.jspdf && window.jspdf.jsPDF;
    if (!lib) throw new Error('The PDF library could not load. Check your internet connection.');
    ctx = ctx || {};

    const doc = new lib({ unit: 'pt', format: 'a4' });
    const W = 595.28;
    const M = 42;
    const R = W - M;
    const GREY_LINE = 200;
    let y = 58;

    const text = (s, x, yy, opts) => doc.text(safe(s), x, yy, opts);
    const bold = (size) => { doc.setFont('helvetica', 'bold'); doc.setFontSize(size); };
    const normal = (size) => { doc.setFont('helvetica', 'normal'); doc.setFontSize(size); };
    const rule = (yy) => { doc.setDrawColor(225); doc.setLineWidth(0.8); doc.line(M, yy, R, yy); };

    // ----- title -----
    doc.setTextColor(20);
    bold(21);
    text(ORG.title, M, y);
    y += 18;

    // ----- header: logo, organisation, order number -----
    const headTop = y;
    let textX = M;
    if (window.PDF_LOGO) {
      try {
        const props = doc.getImageProperties(window.PDF_LOGO);
        const logoW = 70;
        const logoH = logoW * props.height / props.width;
        doc.addImage(window.PDF_LOGO, props.fileType || 'JPEG', M, headTop, logoW, logoH);
        textX = M + logoW + 14;
      } catch (e) { /* the PDF still works without the logo */ }
    }
    let ty = headTop + 10;
    bold(10);
    text(ORG.name, textX, ty); ty += 12;
    normal(9);
    text(ORG.unit, textX, ty); ty += 11;
    const wa = String(ctx.whatsapp || '').replace(/\D/g, '');
    if (wa) { text(wa, textX, ty); ty += 11; }
    ty += 8;
    doc.splitTextToSize(safe(ORG.note), 270).forEach((line) => { doc.text(line, textX, ty); ty += 11; });

    bold(9);
    text('Order No:', 400, headTop + 10);
    bold(13);
    text('#' + order.id, 400, headTop + 27);

    y = Math.max(ty, headTop + 74) + 8;
    rule(y);
    y += 24;

    // ----- received at + status -----
    bold(10); text('Received At', M + 3, y);
    normal(10); text(formatTime(order.claimed_at), M + 3, y + 14);

    const boxX = 400, boxW = R - boxX, labelW = 62, rowH = 22;
    const done = order.status === 'completed';
    doc.setDrawColor(70); doc.setLineWidth(0.7);
    doc.rect(boxX, y - 14, boxW, rowH);
    doc.line(boxX + labelW, y - 14, boxX + labelW, y - 14 + rowH);
    bold(10); text('Status', boxX + 7, y + 1);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(done ? 23 : 160, done ? 121 : 100, done ? 77 : 0);
    text(done ? 'Completed' : 'Pending', boxX + labelW + 7, y + 1);
    doc.setTextColor(20);

    y += 40;
    rule(y);
    y += 28;

    // ----- customer details -----
    bold(13); text('Customer Details', M, y);
    y += 24;

    const col2 = 300;
    const field = (label, value, x, yy, width) => {
      bold(10); text(label, x, yy);
      normal(10);
      const lines = doc.splitTextToSize(safe(value || '-'), width);
      lines.forEach((l, i) => doc.text(l, x, yy + 14 + i * 12));
      return 14 + lines.length * 12;
    };
    const w1 = 240, w2 = R - col2;
    let leftY = y, rightY = y;
    leftY += field('Name', order.student_name, M + 3, leftY, w1) + 12;
    rightY += field('Student ID', order.student_id, col2, rightY, w2) + 12;
    leftY += field('Nombor Telefon', order.student_phone, M + 3, leftY, w1) + 12;
    rightY += field('Kod Program', order.program_code, col2, rightY, w2) + 12;
    leftY += field('Email', order.student_email, M + 3, leftY, w1) + 4;
    y = Math.max(leftY, rightY) + 6;
    rule(y);
    y += 26;

    // ----- items table -----
    bold(13); text('Order Items', M, y);
    y += 14;

    const items = order.claim_items || [];
    const cNum = 34, cQty = 70;
    const tableW = R - M;
    const xItem = M + cNum;
    const xQty = R - cQty;
    const rowH2 = 26;

    const cellBorder = () => { doc.setDrawColor(GREY_LINE); doc.setLineWidth(0.6); };
    const headerRow = () => {
      doc.setFillColor(232, 232, 232);
      doc.rect(M, y, tableW, rowH2, 'F');
      cellBorder();
      doc.rect(M, y, tableW, rowH2);
      doc.line(xItem, y, xItem, y + rowH2);
      doc.line(xQty, y, xQty, y + rowH2);
      bold(10);
      text('#', M + 8, y + 17);
      text('Item', xItem + 8, y + 17);
      text('Qty', xQty + 8, y + 17);
      y += rowH2;
    };
    headerRow();

    items.forEach((it, idx) => {
      if (y + rowH2 > 770) { doc.addPage(); y = 58; headerRow(); }
      cellBorder();
      doc.rect(M, y, tableW, rowH2);
      doc.line(xItem, y, xItem, y + rowH2);
      doc.line(xQty, y, xQty, y + rowH2);
      normal(10);
      text(String(idx + 1), M + 8, y + 17);
      const nameLines = doc.splitTextToSize(safe(it.product_name), xQty - xItem - 16);
      text(nameLines[0], xItem + 8, y + 17);
      text(String(it.quantity), xQty + 8, y + 17);
      y += rowH2;
    });

    // ----- pickup -----
    const pickup = ctx.pickupLocation ? 'Pickup : ' + ctx.pickupLocation : '';
    if (pickup) {
      normal(10);
      const lines = doc.splitTextToSize(safe(pickup), tableW - 16);
      const h = Math.max(rowH2, lines.length * 12 + 14);
      if (y + h > 790) { doc.addPage(); y = 58; }
      cellBorder();
      doc.rect(M, y, tableW, h);
      lines.forEach((l, i) => doc.text(l, M + 8, y + 17 + i * 12));
      y += h;
    }
    if (ctx.pickupNote && String(ctx.pickupNote).trim()) {
      y += 16;
      normal(9.5);
      doc.setTextColor(80);
      doc.splitTextToSize(safe(ctx.pickupNote), tableW).forEach((l) => {
        if (y > 800) { doc.addPage(); y = 58; }
        doc.text(l, M, y);
        y += 12;
      });
      doc.setTextColor(20);
    }

    doc.setProperties({ title: 'Order #' + order.id + ' - Food Bank UiTMCS 2' });
    doc.save('order-' + order.id + (slug(order.student_name) ? '-' + slug(order.student_name) : '') + '.pdf');
  }

  window.OrderPdf = { download: download };
})();
