// The seller agreement a student signs before they can sell or tutor.
// Change VERSION whenever the wording changes, so admins can see which version someone signed.
const VERSION = 'v2'; // v2 added the file review rule

const TERMS = [
  {
    title: 'Authentic items only',
    text: 'Everything I list is genuine and exactly as described. I will not sell counterfeit, fake or misleading items.',
  },
  {
    title: 'Legal items only',
    text: 'I will not sell stolen goods or anything illegal or unsafe, including weapons, drugs, alcohol, tobacco, or hazardous chemicals and batteries.',
  },
  {
    title: 'I own what I sell',
    text: 'I will only sell items that belong to me. Notes I upload are my own work, or I have permission to share them.',
  },
  {
    title: 'Respect copyright',
    text: 'I will not upload pirated textbooks, publisher slides, solution manuals, or exam and assignment papers that are not mine to share.',
  },
  {
    title: 'Academic honesty',
    text: 'I will not sell completed assignments, lab reports or exam answers, and I will not offer to do coursework or exams for anyone. Tutoring means helping students learn.',
  },
  {
    title: 'Admin review of my files',
    text: 'Before a listing goes live, an EduMarket admin opens and checks the files I upload (such as PDF notes) to make sure they follow this agreement. Admins may also check them later, for example after a report. I will be notified every time an admin opens my file. Admins use my files only for this review and never share them; only buyers who pay can download them.',
  },
  {
    title: 'Honest descriptions and prices',
    text: 'Titles, photos, page counts and condition will be accurate. I will mention any damage or missing parts.',
  },
  {
    title: 'Safe meetups',
    text: 'I will meet buyers only in public places on campus, arrive at the agreed time, and cancel early if I cannot make it.',
  },
  {
    title: 'Respond and resolve',
    text: 'I will answer buyer questions and messages politely and work with the admin to resolve any dispute or report.',
  },
  {
    title: 'Admin decisions',
    text: 'I understand the admin may remove my listings, cancel my selling rights or suspend my account if I break these rules.',
  },
];

const CAN_SELL = ['notes', 'textbook', 'hardware', 'tutoring'];

// Separate consent the seller must tick, so it is clear and recorded on its own.
const REVIEW_CONSENT = 'I give consent for EduMarket admins to open and review the files I upload before approval and when checking a report. I understand I will be notified each time this happens.';

module.exports = { VERSION, TERMS, CAN_SELL, REVIEW_CONSENT };
