// Generates the demo note PDFs in storage/seed/notes (already committed; run again only if you want to regenerate).
const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');

const out = path.join(__dirname, '..', 'storage', 'seed', 'notes');
fs.mkdirSync(out, { recursive: true });

const notes = [
  ['cse221-dbms.pdf', 'CSE 221', 'Database Systems', ['ER Modelling', 'Relational Algebra', 'SQL Joins', 'Normalization (1NF to BCNF)', 'Transactions and ACID', 'Indexing and B+ Trees']],
  ['cse211-algo.pdf', 'CSE 211', 'Algorithms: Solved Past Questions', ['Asymptotic Notation', 'Divide and Conquer', 'Greedy Algorithms', 'Dynamic Programming', 'Graph Traversal', 'Shortest Paths']],
  ['cse281-toc.pdf', 'CSE 281', 'Theory of Computing', ['Alphabets, Strings, Languages', 'DFA: Formal Definition', 'Designing DFAs', 'NFA and Subset Construction', 'Regular Expressions', 'Pumping Lemma']],
  ['cse381-embedded.pdf', 'CSE 381', 'Embedded Systems Summary', ['Microcontroller Architecture', 'GPIO', 'Timers and Counters', 'Interrupts', 'ADC', 'UART, I2C and SPI']],
  ['mat111-calculus.pdf', 'MAT 111', 'Calculus I', ['Limits', 'Continuity', 'Derivatives', 'Applications of Derivatives', 'Integration Techniques', 'Definite Integrals']],
  ['cse4111-ml.pdf', 'CSE 4111', 'Machine Learning Notes', ['What is ML?', 'Covariance and Variance', 'Eigen Decomposition', 'PCA Step by Step', 'Linear Regression', 'Gradient Descent']],
  ['cse311-os.pdf', 'CSE 311', 'Operating Systems Notes', ['Processes and Threads', 'FCFS and SJF', 'Round Robin', 'Priority Scheduling', 'Deadlock Conditions', "Banker's Algorithm"]],
];

for (const [file, code, title, topics] of notes) {
  const doc = new PDFDocument({ size: 'A4', margin: 56 });
  doc.pipe(fs.createWriteStream(path.join(out, file)));
  topics.forEach((topic, i) => {
    if (i > 0) doc.addPage();
    doc.rect(0, 0, doc.page.width, 70).fill('#1F5F4A');
    doc.fillColor('#FFFFFF').font('Courier-Bold').fontSize(12).text(`${code}  |  ${title}`, 56, 28);
    doc.fillColor('#161616').font('Helvetica-Bold').fontSize(22).text(`${i + 1}. ${topic}`, 56, 110);
    doc.moveDown(0.8).font('Helvetica').fontSize(11.5).fillColor('#333333');
    for (let p = 0; p < 5; p++) {
      doc.text(`Key idea ${p + 1}: ${topic} is explained here with the formal definition first, then a small example you can solve in under two minutes. ` +
        'Read the definition, trace the example by hand, and then try the practice question at the end of the page. ' +
        'Exam tip: write the definition exactly as given, examiners look for every component.', { lineGap: 4 });
      doc.moveDown(0.6);
    }
    doc.font('Courier').fontSize(10).fillColor('#1F5F4A')
      .text('Practice: solve the past-question variant of this topic and compare with the worked answer on the next page.', { lineGap: 3 });
    doc.page.margins.bottom = 0;
    doc.font('Helvetica').fontSize(9).fillColor('#888888').text(`Page ${i + 1} of ${topics.length}  -  EduMarket demo notes`, 56, doc.page.height - 40, { lineBreak: false });
    doc.page.margins.bottom = 56;
  });
  doc.end();
}
console.log('Sample PDFs written to', out);
