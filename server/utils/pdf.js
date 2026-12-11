const fs = require('fs');
const { PDFDocument, StandardFonts, rgb, degrees } = require('pdf-lib');
const PDFKit = require('pdfkit');

async function countPages(fullPath) {
  try {
    const doc = await PDFDocument.load(fs.readFileSync(fullPath), { ignoreEncryption: true });
    return doc.getPageCount();
  } catch {
    return null;
  }
}

// First N pages of a notes PDF, stamped with a diagonal watermark.
async function buildPreview(fullPath, title, pages = 2) {
  const src = await PDFDocument.load(fs.readFileSync(fullPath), { ignoreEncryption: true });
  const out = await PDFDocument.create();
  const count = Math.min(pages, src.getPageCount());
  const copied = await out.copyPages(src, [...Array(count).keys()]);
  const bold = await out.embedFont(StandardFonts.HelveticaBold);
  const mono = await out.embedFont(StandardFonts.Courier);

  for (const page of copied) {
    out.addPage(page);
    const { width, height } = page.getSize();
    const size = Math.min(width, height) / 7;
    for (let i = -1; i <= 1; i++) {
      page.drawText('EDUMARKET PREVIEW', {
        x: width * 0.1, y: height / 2 + i * height * 0.3, size, font: bold,
        color: rgb(0.89, 0.34, 0.18), opacity: 0.18, rotate: degrees(32),
      });
    }
    page.drawRectangle({ x: 0, y: 0, width, height: 34, color: rgb(0.09, 0.09, 0.09) });
    page.drawText(`Preview only. Buy "${title.slice(0, 60)}" on EduMarket to unlock all pages.`, {
      x: 16, y: 12, size: 9, font: mono, color: rgb(1, 0.88, 0.4),
    });
  }
  out.setTitle(`Preview - ${title}`);
  return Buffer.from(await out.save());
}

// Mock-checkout invoice, streamed straight to the response.
function streamInvoice(res, order, items, buyer) {
  const doc = new PDFKit({ size: 'A4', margin: 50 });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="EduMarket-Invoice-${order.id}.pdf"`);
  doc.pipe(res);

  const ink = '#161616', green = '#1F5F4A', coral = '#E4572E';
  doc.rect(50, 50, 495, 80).lineWidth(2).strokeColor(ink).stroke();
  doc.font('Helvetica-Bold').fontSize(26).fillColor(ink).text('EduMarket', 70, 68);
  doc.font('Courier').fontSize(10).fillColor(green).text('CAMPUS RESOURCE & TUTORING MARKETPLACE', 70, 100);
  doc.font('Courier-Bold').fontSize(12).fillColor(coral).text(`INVOICE #EM-${String(order.id).padStart(5, '0')}`, 330, 70, { width: 200, align: 'right' });
  doc.font('Courier').fontSize(10).fillColor(ink).text(`Date: ${order.created_at}`, 330, 90, { width: 200, align: 'right' });

  doc.font('Helvetica-Bold').fontSize(11).fillColor(ink).text('Billed to', 50, 160);
  doc.font('Helvetica').fontSize(10).text(`${buyer.name}\n${buyer.email}\nStudent ID: ${buyer.student_id || '-'}`, 50, 176);
  doc.font('Helvetica-Bold').fontSize(11).text('Payment', 330, 160);
  doc.font('Helvetica').fontSize(10).text(
    `Method: ${{ bkash: 'bKash', nagad: 'Nagad', card: 'Card', cash: 'Cash at meetup' }[order.payment_method]}\nReference: ${order.payment_ref}\nStatus: ${order.status}`,
    330, 176
  );

  let y = 250;
  doc.rect(50, y, 495, 24).fill(ink);
  doc.font('Courier-Bold').fontSize(10).fillColor('#FFFFFF');
  doc.text('ITEM', 60, y + 8).text('DELIVERY', 330, y + 8).text('QTY', 420, y + 8).text('AMOUNT', 465, y + 8);
  y += 30;
  doc.font('Helvetica').fontSize(10).fillColor(ink);
  for (const it of items) {
    doc.text(it.title_snapshot, 60, y, { width: 260 });
    doc.text(it.fulfillment === 'digital' ? 'Instant PDF' : 'Campus meetup', 330, y);
    doc.text(String(it.qty), 425, y);
    doc.text(`BDT ${(it.price * it.qty).toFixed(2)}`, 465, y);
    y += Math.max(22, doc.heightOfString(it.title_snapshot, { width: 260 }) + 10);
    doc.moveTo(50, y - 6).lineTo(545, y - 6).lineWidth(0.5).strokeColor('#BBBBBB').stroke();
  }
  y += 6;
  doc.rect(345, y, 200, 34).lineWidth(2).strokeColor(ink).stroke();
  doc.font('Helvetica-Bold').fontSize(13).fillColor(ink).text(`Total  BDT ${Number(order.total).toFixed(2)}`, 355, y + 11, { width: 180, align: 'right' });

  doc.font('Courier').fontSize(9).fillColor('#777777')
    .text('This is a demo invoice from a mock checkout. No real money was charged.', 50, 760, { width: 495, align: 'center' });
  doc.end();
}

module.exports = { countPages, buildPreview, streamInvoice };
