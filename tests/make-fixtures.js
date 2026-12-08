// Generates PDFs for the browser tests (needs only core/vendor/pdf-lib.min.js).
const { PDFDocument, StandardFonts, degrees } = require('../core/vendor/pdf-lib.min.js');
const fs = require('fs');
(async () => {
  const d = await PDFDocument.create(); d.setAuthor('Secret Author'); d.setTitle('Secret Title'); d.setProducer('Secret Producer');
  const f = await d.embedFont(StandardFonts.Helvetica);
  const p = d.addPage([400, 300]); p.drawText('Nom: ______  IBAN FR76 3000 6000 0112 3456 7890 189', { x: 20, y: 270, size: 10, font: f });
  const form = d.getForm(); form.createTextField('nom').addToPage(p, { x: 50, y: 200, width: 200, height: 24 }); form.createCheckBox('ok').addToPage(p, { x: 50, y: 150, width: 20, height: 20 });
  d.addPage([300, 300]).drawText('Page two', { x: 20, y: 250, size: 14, font: f });
  fs.writeFileSync(__dirname + '/fixtures/form.pdf', await d.save());
  const r = await PDFDocument.create(); const rp = r.addPage([300, 400]); rp.setRotation(degrees(90)); rp.drawText('Rotated page', { x: 20, y: 350, size: 14, font: await r.embedFont(StandardFonts.Helvetica) });
  fs.writeFileSync(__dirname + '/fixtures/rotated.pdf', await r.save());
  const big = await PDFDocument.create();   // a "scan": big noisy image so compression has something to do
  const W = 1200, H = 1600, raw = Buffer.alloc(W * H * 3); for (let i = 0; i < raw.length; i++) raw[i] = (Math.sin(i / 1000) * 90 + 128 + Math.random() * 60) | 0;
  fs.writeFileSync(__dirname + '/fixtures/noise.raw', raw);
})();
