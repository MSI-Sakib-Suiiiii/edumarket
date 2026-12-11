# EduMarket

**A peer-to-peer campus marketplace for course notes, used textbooks, lab hardware and peer tutoring.**

EduMarket is our Web & Internet Programming Lab project at Southeast University. Students list what they no longer need, find it by course code, unlock digital notes the moment they check out, meet on campus for physical items, and book an hour with a senior who aced the course. An admin keeps the board honest by approving listings, checking student IDs and settling disputes.

> Payments are simulated. No real money moves, and no card or wallet details are stored.

---

## Contents

- [Features](#features)
- [Tech stack](#tech-stack)
- [Screenshots](#screenshots)
- [Getting started (XAMPP)](#getting-started-xampp)
- [Demo accounts](#demo-accounts)
- [Project structure](#project-structure)
- [API overview](#api-overview)
- [Testing](#testing)
- [Design notes](#design-notes)
- [Team](#team)

---

## Features

### Core features (from the proposal)

| Role | What they can do |
| --- | --- |
| **Guest** | Browse the catalog, search and filter by course code, department, type, price and seller rating, read listing details, Q&A and reviews, preview notes, see tutoring slots |
| **Buyer** | Cart with several items, one checkout, instant PDF unlock for notes, campus meetup flow for physical items, confirm receipt, rate and review after purchase, ask sellers questions |
| **Seller** | List digital notes (PDF), textbooks and lab hardware, edit or remove listings, answer questions, set meetup place and time, track sales |
| **Peer tutor** | Publish hourly slots per course, accept or decline requests, mark sessions complete |
| **Admin** | Approve, reject or flag listings, verify student ID cards, suspend users, resolve disputes, add courses |

Every student account can buy, sell and tutor. Roles are about what you do, not separate sign-ups.

### 8 new features added after faculty feedback

1. **Real-time buyer and seller chat** with Socket.io: live messages, typing indicator, unread counts, REST fallback when the socket is offline.
2. **Wishlist and notifications**: save listings, get notified when a seller drops the price, when your question is answered, when a meetup is set, and more. Notifications arrive live through the bell in the header.
3. **Watermarked PDF preview**: buyers see the first 2 pages of any notes, stamped "EDUMARKET PREVIEW", before paying. The full file stays private until purchase.
4. **Mock checkout with PDF invoice**: bKash, Nagad, card or cash on meetup (all simulated, with input validation), a payment reference, and a downloadable PDF invoice for every order.
5. **Seller dashboard charts** with Chart.js: 6 months of revenue and items sold, revenue split by category, top listings, tutoring earnings and rating.
6. **Report and dispute center**: report a listing, a user or an order. Order disputes freeze the order, notify the other side and the admin, and the admin can refund (mock), hide a listing or suspend a user.
7. **Tutor booking calendar with post-session rating**: month calendar of open slots, booking with a note, tutor confirms, and the student rates the tutor after the session. Ratings show on the tutor's public profile.
8. **Course-based recommendations**: "picked for you" on the home page from the courses you bought for or tutored, "students also bought" and "more for this course" on every listing.

### Also included

- Public student profiles with listings, reviews and tutoring ratings
- Student ID verification badge
- JWT login, bcrypt password hashing, rate-limited login, helmet security headers, file type checks on uploads, private storage for notes and ID cards
- Responsive layout that works on phones

---

## Tech stack

| Layer | Tools |
| --- | --- |
| Frontend | HTML5, Tailwind CSS 3, vanilla JavaScript (ES modules), Chart.js, Socket.io client |
| Backend | Node.js, Express 5, JWT (jsonwebtoken), bcryptjs, Multer, Socket.io, pdf-lib, PDFKit, helmet, express-rate-limit |
| Database | MySQL / MariaDB (XAMPP) with mysql2 |
| Fonts | Fraunces, Instrument Sans, IBM Plex Mono (self-hosted through Fontsource) |

---

## Screenshots

Add your own screenshots to `docs/screenshots/` after running the project, then they show up here.

| Home | Catalog | Listing |
| --- | --- | --- |
| ![Home](docs/screenshots/home.png) | ![Catalog](docs/screenshots/catalog.png) | ![Listing](docs/screenshots/listing.png) |

| Seller dashboard | Tutor calendar | Chat | Admin |
| --- | --- | --- | --- |
| ![Dashboard](docs/screenshots/dashboard.png) | ![Tutors](docs/screenshots/tutors.png) | ![Chat](docs/screenshots/chat.png) | ![Admin](docs/screenshots/admin.png) |

---

## Getting started (XAMPP)

### 1. Install what you need

- [Node.js](https://nodejs.org/) 18 or newer
- [XAMPP](https://www.apachefriends.org/) (we only need its MySQL)
- VS Code (optional, recommended extensions are in `.vscode/extensions.json`)

### 2. Start MySQL

Open the XAMPP Control Panel and press **Start** next to **MySQL**. Apache is not needed.

### 3. Install packages and set up the environment

```bash
npm install
cp .env.example .env
```

On Windows Command Prompt use `copy .env.example .env` instead of `cp`.

The defaults in `.env` match a fresh XAMPP install (user `root`, empty password, port 3306). Change `DB_PASSWORD` if you set a MySQL password, and set your own `JWT_SECRET`.

### 4. Create the database with demo data

```bash
npm run db:setup
```

This runs `database/schema.sql` and `database/seed.sql`. You can also import those two files in phpMyAdmin (http://localhost/phpmyadmin), schema first.

### 5. Run the app

```bash
npm run dev
```

Open **http://localhost:3000**. `npm start` runs it without auto-restart.

### Changing styles

The compiled CSS (`public/css/app.css`) is committed, so the site works right after cloning. If you change Tailwind classes in the HTML or JS, rebuild it:

```bash
npm run build:css     # once
npm run watch:css     # rebuild on every save
```

### Troubleshooting

| Problem | Fix |
| --- | --- |
| `Cannot connect to MySQL` | Start MySQL in XAMPP, check the port and password in `.env` |
| `ER_ACCESS_DENIED_ERROR` | Your MySQL `root` has a password, put it in `DB_PASSWORD` |
| Port 3000 is busy | Change `PORT` in `.env` |
| Demo data looks messy after testing | Run `npm run db:setup` again to reset it |

---

## Demo accounts

All student accounts use the password **`Student@123`**. The login page also has one-click demo buttons.

| Email | Password | Good for testing |
| --- | --- | --- |
| `admin@edumarket.test` | `Admin@123` | Admin desk: listing queue, ID checks, disputes, users |
| `rafi@edumarket.test` | `Student@123` | Seller with sales history, charts, meetups to set |
| `nusrat@edumarket.test` | `Student@123` | Buyer with orders, wishlist, a tutoring session to rate, chats |
| `tanvir@edumarket.test` | `Student@123` | Peer tutor with slots and booking requests, also sells |
| `mim@edumarket.test` | `Student@123` | New EEE student with an ID waiting for verification |
| `farhan@edumarket.test` | `Student@123` | BBA student selling books, unverified ID |
| `sadia@edumarket.test` | `Student@123` | Fresh buyer with no orders yet |

### A quick demo script

1. Log in as **Nusrat**, open a notes listing, view the free preview, add to cart and check out with bKash (use any number like `01711000000`). Download the PDF and the invoice.
2. Message the seller from the listing. Log in as **Rafi** in another browser (or a private window) and reply. Messages appear live.
3. As **Rafi**, open Dashboard → Sales and set a meetup for a hardware order. Check the charts in Overview.
4. As **Tanvir**, add a tutoring slot. As Nusrat, book it from the Tutors page. Back as Tanvir, confirm it. Nusrat can rate the session that is already marked completed.
5. As **Admin**, approve the pending listings, verify Mim's ID card, and resolve the open dispute with a mock refund.

---

## Project structure

```
edumarket/
├── database/
│   ├── schema.sql            # 14 tables
│   └── seed.sql              # demo users, courses, listings, orders, chats
├── public/                   # frontend served by Express
│   ├── *.html                # one file per page
│   ├── css/                  # app.css (built by Tailwind), fonts.css
│   ├── img/
│   └── js/
│       ├── core.js           # API helper, session, cart, header, toasts, cards
│       ├── calendar.js       # month calendar for tutoring
│       └── pages/            # one script per page
├── server/
│   ├── server.js             # Express app, security headers, static files
│   ├── socket.js             # Socket.io chat and live notifications
│   ├── config/db.js          # MySQL connection pool
│   ├── middleware/           # auth (JWT), upload (Multer)
│   ├── routes/               # auth, listings, orders, tutoring, chat, wishlist,
│   │                         # notifications, reports, admin, public
│   └── utils/                # validation helpers, notifications, PDF tools
├── scripts/
│   ├── db-setup.js           # creates the database and loads the seed
│   ├── e2e-test.js           # end-to-end API test for every role
│   └── make-sample-pdfs.js   # regenerates the demo notes PDFs
├── src/input.css             # Tailwind source and the design system components
├── storage/                  # uploads (images are public, notes and IDs are private)
│   └── seed/                 # demo PDFs and a demo ID card
├── docs/screenshots/
├── .env.example
└── tailwind.config.js
```

---

## API overview

All endpoints are under `/api`. Protected routes need `Authorization: Bearer <token>`.

| Area | Endpoints |
| --- | --- |
| Auth | `POST /auth/register`, `POST /auth/login`, `GET/PUT /auth/me`, `PUT /auth/password`, `POST /auth/id-card` |
| Listings | `GET /listings` (filters: `q, course, dept, category, min, max, rating, seller, sort`), `GET /listings/:id`, `POST /listings`, `PUT /listings/:id`, `DELETE /listings/:id`, `GET /listings/:id/preview`, `GET /listings/:id/download`, `GET /listings/:id/recommendations`, `POST /listings/:id/questions`, `POST /listings/questions/:qid/answer` |
| Orders | `POST /orders`, `GET /orders/mine`, `GET /orders/sales`, `GET /orders/seller-stats`, `GET /orders/:id/invoice`, `PUT /orders/items/:id/meetup`, `PUT /orders/items/:id/confirm`, `PUT /orders/items/:id/cancel`, `POST /orders/items/:id/review` |
| Tutoring | `GET /tutoring/slots`, `POST /tutoring/slots`, `DELETE /tutoring/slots/:id`, `POST /tutoring/slots/:id/book`, `GET /tutoring/mine`, `GET /tutoring/bookings`, `PUT /tutoring/bookings/:id`, `POST /tutoring/bookings/:id/rate`, `GET /tutoring/tutors/:id/reviews` |
| Chat | `GET /chat`, `POST /chat/start`, `GET/POST /chat/:id/messages`, plus Socket.io events `chat:send`, `chat:message`, `chat:typing`, `notification` |
| Wishlist and notifications | `GET /wishlist`, `POST/DELETE /wishlist/:listingId`, `GET /notifications`, `PUT /notifications/read-all`, `PUT /notifications/:id/read` |
| Reports | `POST /reports`, `GET /reports/mine` |
| Admin | `GET /admin/stats`, `GET/PUT /admin/listings`, `GET /admin/users`, `PUT /admin/users/:id/status`, `GET /admin/verifications`, `GET /admin/users/:id/id-card`, `PUT /admin/users/:id/verify`, `GET/PUT /admin/reports`, `GET /admin/orders`, `POST /admin/courses` |
| Public | `GET /courses`, `GET /stats`, `GET /users/:id`, `GET /recommendations`, `GET /health` |

---

## Testing

With the server running on fresh demo data:

```bash
npm run db:setup
npm start
# in a second terminal
npm run test:e2e
```

The test walks through guest browsing, registration, listing and approval, wishlist price drops, Q&A, multi-item checkout, PDF download, meetups, reviews, invoices, seller stats, live chat over Socket.io, tutoring bookings and ratings, recommendations, reports, disputes with refunds, ID verification and suspension. It changes data, so run `npm run db:setup` afterwards to reset.

---

## Design notes

The look is built around a campus notice board, "the campus stall": warm paper background, ink outlines, hard offset shadows, price tags with a punched hole, perforated tutoring tickets and course codes stamped like library labels. Each category has its own color and pattern (notes are yellow with ruled lines, textbooks blue with a grid, hardware peach with dots), so a listing without a photo still gets a cover. All components live in `src/input.css`.

---

## Team

Web & Internet Programming Lab, Southeast University.

<!-- Add team member names and IDs here -->
