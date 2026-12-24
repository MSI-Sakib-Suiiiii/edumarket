// Generates the demo note PDFs in storage/seed/notes (already committed; run again only if you want to regenerate).
const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');

const out = path.join(__dirname, '..', 'storage', 'seed', 'notes');
fs.mkdirSync(out, { recursive: true });

const notes = [
  ['cse221-dbms.pdf', '#1D4ED8', 'CSE 221', 'Database Systems', ['ER Modelling', 'Relational Algebra', 'SQL Joins', 'Normalization (1NF to BCNF)', 'Transactions and ACID', 'Indexing and B+ Trees']],
  ['cse211-algo.pdf', '#7C3AED', 'CSE 211', 'Algorithms: Solved Past Questions', ['Asymptotic Notation', 'Divide and Conquer', 'Greedy Algorithms', 'Dynamic Programming', 'Graph Traversal', 'Shortest Paths']],
  ['cse281-toc.pdf', '#0F766E', 'CSE 281', 'Theory of Computing', ['Alphabets, Strings, Languages', 'DFA: Formal Definition', 'Designing DFAs', 'NFA and Subset Construction', 'Regular Expressions', 'Pumping Lemma']],
  ['cse381-embedded.pdf', '#B45309', 'CSE 381', 'Embedded Systems Summary', ['Microcontroller Architecture', 'GPIO', 'Timers and Counters', 'Interrupts', 'ADC', 'UART, I2C and SPI']],
  ['mat111-calculus.pdf', '#BE123C', 'MAT 111', 'Calculus I', ['Limits', 'Continuity', 'Derivatives', 'Applications of Derivatives', 'Integration Techniques', 'Definite Integrals']],
  ['cse4111-ml.pdf', '#4338CA', 'CSE 4111', 'Machine Learning Notes', ['What is ML?', 'Covariance and Variance', 'Eigen Decomposition', 'PCA Step by Step', 'Linear Regression', 'Gradient Descent']],
  ['cse311-os.pdf', '#047857', 'CSE 311', 'Operating Systems Notes', ['Processes and Threads', 'FCFS and SJF', 'Round Robin', 'Priority Scheduling', 'Deadlock Conditions', "Banker's Algorithm"]],
  ['cse321-networks.pdf', '#0369A1', 'CSE 321', 'Computer Networks Notes', ['The OSI and TCP/IP Models', 'IP Addressing and Subnetting', 'Routing: Distance Vector and Link State', 'TCP: Reliable Delivery', 'Congestion Control', 'DNS and HTTP']],
];

// Each course gets its own header colour, so the listing thumbnails are easy to tell apart.
for (const [file, color, code, title, topics] of notes) {
  const doc = new PDFDocument({ size: 'A4', margin: 56 });
  doc.pipe(fs.createWriteStream(path.join(out, file)));
  topics.forEach((topic, i) => {
    if (i > 0) doc.addPage();
    doc.rect(0, 0, doc.page.width, 70).fill(color);
    doc.fillColor('#FFFFFF').font('Courier-Bold').fontSize(12).text(`${code}  |  ${title}`, 56, 28);
    doc.fillColor('#161616').font('Helvetica-Bold').fontSize(22).text(`${i + 1}. ${topic}`, 56, 110);
    doc.moveDown(0.8).font('Helvetica').fontSize(11.5).fillColor('#333333');
    for (let p = 0; p < 5; p++) {
      doc.text(`Key idea ${p + 1}: ${topic} is explained here with the formal definition first, then a small example you can solve in under two minutes. ` +
        'Read the definition, trace the example by hand, and then try the practice question at the end of the page. ' +
        'Exam tip: write the definition exactly as given, examiners look for every component.', { lineGap: 4 });
      doc.moveDown(0.6);
    }
    doc.font('Courier').fontSize(10).fillColor(color)
      .text('Practice: solve the past-question variant of this topic and compare with the worked answer on the next page.', { lineGap: 3 });
    doc.page.margins.bottom = 0;
    doc.font('Helvetica').fontSize(9).fillColor('#888888').text(`Page ${i + 1} of ${topics.length}  -  EduMarket demo notes`, 56, doc.page.height - 40, { lineBreak: false });
    doc.page.margins.bottom = 56;
  });
  doc.end();
}
console.log('Sample PDFs written to', out);
