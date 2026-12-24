# EduMarket

[![Tests](https://github.com/MSI-Sakib-Suiiiii/edumarket/actions/workflows/tests.yml/badge.svg)](https://github.com/MSI-Sakib-Suiiiii/edumarket/actions/workflows/tests.yml) [![Live site](https://img.shields.io/badge/live-edumarket--l3ck.onrender.com-2563EB)](https://edumarket-l3ck.onrender.com) ![Node.js](https://img.shields.io/badge/Node.js-Express%205-339933) ![MySQL](https://img.shields.io/badge/MySQL-8-4479A1) ![Socket.io](https://img.shields.io/badge/Socket.io-WebRTC-010101)

**A peer-to-peer campus marketplace for course notes, used textbooks, lab hardware and peer tutoring.**

**Live site: [edumarket-l3ck.onrender.com](https://edumarket-l3ck.onrender.com)** (free hosting, so the first visit can take up to a minute while it wakes up). Try it with any demo student account below.

![EduMarket home page](docs/screenshots/home.png)

EduMarket is our Web & Internet Programming Lab project at Southeast University. Students list what they no longer need, find it by course code, unlock digital notes the moment they check out, meet on campus for physical items, and book a tutoring session with a senior student. An admin approves listings, checking student IDs and settling disputes.

> Payments are simulated. No real money moves, and no card or wallet details are stored.

---

## Contents

- [Features](#features)
- [Tech stack](#tech-stack)
- [Screenshots](#screenshots)
- [Getting started (XAMPP)](#getting-started-xampp)
- [Demo accounts](#demo-accounts)
- [Put it online (Render + Aiven, free)](#put-it-online-render--aiven-free)
- [Project structure](#project-structure)
- [API overview](#api-overview)
- [Testing](#testing)
- [Demo images](#demo-images)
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
| **Admin** | Approve, reject or flag listings, verify student ID cards, approve or revoke sellers, suspend users, resolve disputes, add courses |

There are only two kinds of account: **admin** and **student**. Every student starts as a **buyer**, and only after an admin verifies the student ID card uploaded at sign-up. To **sell** items or offer **paid tutoring**, a verified student signs the seller agreement (authentic and legal items, own work, copyright, academic honesty, safe meetups) from the dashboard. The admin reviews it under **Seller requests** and approves or rejects it, and can later revoke selling rights, which hides that seller's listings. The agreement includes a separate consent that admins may open uploaded files for review. Admins open notes PDFs inside the admin panel (not as a download), every view is logged with an access log, the seller is notified each time, and a notes listing cannot be approved until its current file has been checked. Until then the student can log in and browse, but cannot buy, sell, book or offer tutoring, use the wishlist, ask questions, message other students or report. They can still read and answer messages from the admin. The admin account is created by the database seed, not through sign-up.

### Standout features

- **Video tutoring in the browser (WebRTC).** Every confirmed online session gets a private video room, so no Zoom or Meet link is needed. It has a camera and microphone check before joining, mute, camera off, **screen sharing** for working through problems, a countdown to the end of the session, and a "muted" indicator for the other person. Audio and video go directly between the two browsers. The server only checks that you are the tutor or the student and relays the connection setup (offer, answer, ICE candidates) over Socket.io. The room opens 15 minutes before the start and closes 30 minutes after the end. See `public/js/pages/call.js` and `server/routes/calls.js`.
- **QR code meetup handover.** For physical items, the buyer opens **Show handover QR** at the meetup. The seller scans it with EduMarket's in-page scanner (camera + the browser's BarcodeDetector, or jsQR where that is missing) or with any phone camera app, because the QR is a link to the scan page. That proves the two met and that the buyer agreed to the handover, and it completes the sale. The buyer's screen turns green when it is scanned. The 8-character one-time code is never sent to the seller, wrong codes are rate-limited, and how each handover was confirmed (QR scan, typed code or buyer button) is stored for disputes. See `public/js/pages/handover.js` and the handover routes in `server/routes/orders.js`.
- **Installable app with offline pages and push notifications (PWA).** A web app manifest and icons let phones and computers install EduMarket like an app. A service worker (`public/sw.js`) saves the site's files and the pages and data you open, so they work offline, with an offline page for the rest. Saved data is cleared on log in and log out, so a shared computer never shows the last person's orders. **Web push** (Push API + VAPID, `server/utils/push.js`) sends messages, meetups, bookings and other notifications to your devices when EduMarket is closed. Pushes go only when you have no EduMarket tab on screen, because open tabs already get them live over Socket.io. Turn it on under Dashboard → Profile. The VAPID key pair is generated once and saved in the database, so the host needs no extra setup.

### 8 new features added after faculty feedback

1. **Messenger-style chat** with Socket.io: live messages, typing indicator, unread counts, REST fallback when the socket is offline. Students message each other one to one. The admin can message anyone (students cannot start a chat with the admin), create **group chats**, add or remove people, and close or reopen a chat. From a report, **Start group chat with buyer and seller** opens a dispute chat with the reporter, the other party and the admin so they can negotiate. Resolving the report posts the decision in that chat and closes it.
2. **Wishlist and notifications**: save listings, get notified when a seller drops the price, when your question is answered, when a meetup is set, and more. Notifications arrive live through the bell in the header.
3. **Watermarked PDF preview**: buyers see the first 2 pages of any notes, stamped "EDUMARKET PREVIEW", before paying. The full file stays private until purchase.
4. **Mock checkout with PDF invoice**: bKash, Nagad, card or cash on meetup (all simulated, with input validation), a payment reference, and a downloadable PDF invoice for every order.
5. **Seller dashboard charts** with Chart.js: 6 months of revenue and items sold, revenue split by category, top listings, tutoring earnings and rating.
6. **Report and dispute center**: report a listing, a user or an order. Order disputes freeze the order, notify the other side and the admin, and the admin can refund (mock), hide a listing or suspend a user.
7. **Tutor booking calendar with post-session rating**: month calendar of open slots, booking with a note, tutor confirms, and the student rates the tutor after the session. Ratings show on the tutor's public profile.
8. **Course-based recommendations**: "picked for you" on the home page from the courses you bought for or tutored, "students also bought" and "more for this course" on every listing.

### Also included

- Public student profiles with listings, reviews and tutoring ratings
- Student ID card required at sign-up, checked by the admin before the account can trade
- JWT login, bcrypt password hashing, rate-limited login, helmet security headers, file type checks on uploads, private storage for notes and ID cards
- Responsive layout that works on phones

---

## Tech stack

| Layer | Tools |
| --- | --- |
| Frontend | HTML5, Tailwind CSS 3, vanilla JavaScript (ES modules), Chart.js, Socket.io client |
| Backend | Node.js, Express 5, JWT (jsonwebtoken), bcryptjs, Multer, Socket.io, pdf-lib, PDFKit, helmet, express-rate-limit |
| Database | MySQL / MariaDB (XAMPP) with mysql2 |

---

## Screenshots

Taken from the live site with the demo data.

| Home | Catalog | Listing |
| --- | --- | --- |
| ![Home](docs/screenshots/home.png) | ![Catalog](docs/screenshots/catalog.png) | ![Listing](docs/screenshots/listing.png) |

| Seller dashboard | Tutor calendar | Chat | Admin |
| --- | --- | --- | --- |
| ![Dashboard](docs/screenshots/dashboard.png) | ![Tutors](docs/screenshots/tutors.png) | ![Chat](docs/screenshots/chat.png) | ![Admin](docs/screenshots/admin.png) |

| QR meetup handover |
| --- |
| ![The buyer's handover QR, scanned by the seller at the meetup](docs/screenshots/handover.png) |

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

All student accounts use the password **`Student@123`**, on the live site and locally. The login page has one-click buttons for them.

The admin password `Admin@123` only works on a local copy set up with `npm run db:setup`. The live site's admin password is private.

| Email | Password | Good for testing |
| --- | --- | --- |
| `admin@edumarket.test` | `Admin@123` (local copy only) | Admin desk: listing queue, ID checks, disputes, users |
| `rafi@edumarket.test` | `Student@123` | Seller with sales history, charts, meetups to set |
| `nusrat@edumarket.test` | `Student@123` | Buyer only (not a seller yet), with orders, wishlist, a tutoring session to rate, chats |
| `tanvir@edumarket.test` | `Student@123` | Peer tutor with slots and booking requests, also sells |
| `mim@edumarket.test` | `Student@123` | New EEE student with an ID waiting for verification (can only browse) |
| `farhan@edumarket.test` | `Student@123` | BBA student selling textbooks |
| `sadia@edumarket.test` | `Student@123` | Buyer whose seller request is waiting for the admin |

### A quick demo script

1. Log in as **Nusrat**, open a notes listing, view the free preview, add to cart and check out with bKash (use any number like `01711000000`). Download the PDF and the invoice.
2. **QR handover:** as **Nusrat**, open My orders and click **Show handover QR** on the multimeter. As **Rafi** on a phone (or a second browser with a webcam), open Sales → **Scan buyer's QR** and point the camera at it, or type the code shown under the QR.
3. Message the seller from the listing. Log in as **Rafi** in another browser (or a private window) and reply. Messages appear live.
4. As the admin, open **Reports**, click **Start group chat with buyer and seller** on the order dispute, and write in it. Log in as **Sadia** (buyer) or **Farhan** (seller) to see the same chat.
5. As **Rafi**, open Dashboard → Sales and set a meetup for a hardware order. Check the charts in Overview.
6. **Video call:** after a fresh `npm run db:setup` there is a confirmed online session happening right now. Log in as **Tanvir** and as **Nusrat** (in another browser or a private window), open Dashboard → Tutoring or My sessions, and click **Video call** on both. On the live site, have Tanvir add an online slot starting in a few minutes, book it as Nusrat, confirm it as Tanvir, then join.
7. As **Tanvir**, add a tutoring slot. As Nusrat, book it from the Tutors page. Back as Tanvir, confirm it. Nusrat can rate the session that is already marked completed.
8. As **Admin**, approve the pending listings, verify Mim's ID card, approve Sadia's seller request under Seller requests, and resolve the open dispute with a mock refund.

---

## Put it online (Render + Aiven, free)

The site runs on [Render](https://render.com) (free web service) with the database on [Aiven](https://aiven.io) (free MySQL). Limits of the free plans:

- The site sleeps after 15 minutes without visitors. The next visit takes about a minute to load.
- Render's disk is wiped on every restart and redeploy. That is why uploads (photos, PDFs, ID cards) are stored in MySQL in production instead of on disk (`FILE_STORAGE=db`, see `server/utils/storage.js`). Locally they go to `storage/`.

**1. Database (Aiven)**
1. Create a free MySQL service on Aiven.
2. From its overview page, copy the **Service URI** and download the **CA certificate**.
3. Create a file `.env.production` in this folder (git ignores it):
   ```
   DATABASE_URL=mysql://avnadmin:PASSWORD@HOST:PORT/defaultdb?ssl-mode=REQUIRED
   ADMIN_PASSWORD=a-long-password-only-you-know
   ```
4. Run `npm run db:setup:prod` once. It creates the `edumarket` database with the demo data and gives the admin account your password instead of the public demo one. **Running it again deletes everything on the live site.** Later schema changes go in `database/migrations/` and are applied automatically when the server starts, without touching existing data.

**2. Web service (Render)**
1. Push this repository to GitHub.
2. On Render choose **New > Blueprint** and pick the repository. `render.yaml` sets the build, start command, health check and a random `JWT_SECRET`.
3. When asked, paste the Aiven Service URI into `DATABASE_URL`, and the contents of the CA certificate into `DB_SSL_CA`.
4. Render gives the site a public address like `https://edumarket-xxxx.onrender.com`. Every push to GitHub redeploys it.

On the live site the admin logs in with `admin@edumarket.test` and the `ADMIN_PASSWORD` from step 1. The demo student accounts keep their public password.

---

## Project structure

```
edumarket/
├── database/
│   ├── schema.sql            # the full current schema, used for fresh installs
│   ├── migrations/           # numbered changes, applied to existing databases at startup
│   └── seed.sql              # demo users, courses, listings, orders, chats
├── public/                   # frontend served by Express
│   ├── *.html                # one file per page
│   ├── css/                  # app.css (built by Tailwind)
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
│   └── utils/                # storage (disk or MySQL), migrations, validation, notifications, PDF tools
├── scripts/
│   ├── db-setup.js           # creates the database and loads the seed
│   ├── e2e-test.js           # end-to-end API test for every role
│   └── make-sample-pdfs.js   # regenerates the demo notes PDFs
├── src/input.css             # Tailwind source and the design system components
├── storage/                  # local uploads (images are public, notes and IDs are private)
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
| Listings | `GET /listings` (filters: `q, course, dept, category, min, max, rating, seller, sort`; add `page` and `per_page` for one page plus the total), `GET /listings/:id`, `POST /listings`, `PUT /listings/:id`, `DELETE /listings/:id`, `GET /listings/:id/preview`, `GET /listings/:id/download`, `GET /listings/:id/recommendations`, `POST /listings/:id/questions`, `POST /listings/questions/:qid/answer` |
| Orders | `POST /orders`, `GET /orders/mine`, `GET /orders/sales`, `GET /orders/seller-stats`, `GET /orders/:id/invoice`, `PUT /orders/items/:id/meetup`, `PUT /orders/items/:id/confirm`, `GET /orders/items/:id/handover` (buyer QR), `GET /orders/items/:id/handover-info`, `POST /orders/items/:id/handover` (seller scan), `PUT /orders/items/:id/cancel`, `POST /orders/items/:id/review` |
| Push | `GET /push/key`, `POST /push/subscribe`, `POST /push/unsubscribe`, `POST /push/test` |
| Video calls | `GET /calls/:bookingId` (access, time window, ICE servers), plus Socket.io events `call:join`, `call:signal`, `call:peer-joined`, `call:peer-left`, `call:leave` |
| Tutoring | `GET /tutoring/slots`, `POST /tutoring/slots`, `DELETE /tutoring/slots/:id`, `POST /tutoring/slots/:id/book`, `GET /tutoring/mine`, `GET /tutoring/bookings`, `PUT /tutoring/bookings/:id`, `POST /tutoring/bookings/:id/rate`, `GET /tutoring/tutors/:id/reviews` |
| Chat | `GET /chat`, `POST /chat/start`, `GET /chat/:id`, `GET/POST /chat/:id/messages`; admin only: `POST /chat/groups`, `POST /chat/report/:reportId`, `POST /chat/:id/members`, `DELETE /chat/:id/members/:userId`, `PUT /chat/:id/close`. Socket.io events `chat:send`, `chat:message`, `chat:typing`, `chat:update`, `notification` |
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

The test makes about 185 checks across every role: guest browsing, registration with an ID card, seller agreements, listing approval with file review, wishlist price drops, Q&A, multi-item checkout, PDF download, meetups, the **QR handover** (including wrong and reused codes), reviews, invoices, seller stats, live chat and group dispute chats over Socket.io, **video call signalling** (who may join, the time window, relaying offers), tutoring bookings and ratings, push subscriptions, the app manifest and service worker, recommendations, reports, refunds, ID verification and suspension. It changes data, so run `npm run db:setup` afterwards to reset.

**On GitHub** the same tests run on every push and pull request (`.github/workflows/tests.yml`), against MySQL 8.4 in the same strict SQL mode as the live database, with production settings (`NODE_ENV=production`, uploads stored in MySQL). The badge at the top of this page shows the latest result.

---

## Demo images

The demo listings ship with pictures in `storage/seed/images` (800×600 JPEG):

- **Notes:** the real first page of each demo PDF in `storage/seed/notes` (made by `scripts/make-sample-pdfs.js`).
- **Textbooks:** original cover artwork drawn for this project. Each shows the book's title, authors and edition, but none is a publisher's cover.
- **Hardware:** photos from Wikimedia Commons, used under their free licenses and fitted to 4:3 on a blurred copy of the photo. Each adapted picture is shared under the same license as its original:

| Listing | Original file | Author | License |
|---|---|---|---|
| Arduino Uno R3 (`arduino-uno.jpg`) | [Arduino Uno - R3.jpg](https://commons.wikimedia.org/wiki/File:Arduino_Uno_-_R3.jpg) | SparkFun Electronics from Boulder, USA | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0) |
| Digital Multimeter DT-830B (`multimeter.jpg`) | [Yellowplastmultimeter.JPG](https://commons.wikimedia.org/wiki/File:Yellowplastmultimeter.JPG) | J S Khurmi (Jon Ascton at en.wikipedia) | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0) |
| Breadboard kit (`breadboard-kit.jpg`) | [400 points breadboard.jpg](https://commons.wikimedia.org/wiki/File:400_points_breadboard.jpg) | oomlout | [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0) |
| ESP32 Dev Board (`esp32-devboard.jpg`) | [ESP32 Espressif ESP-WROOM-32 Dev Board.jpg](https://commons.wikimedia.org/wiki/File:ESP32_Espressif_ESP-WROOM-32_Dev_Board.jpg) | Ubahnverleih | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) |

---

## Design notes

The interface uses a plain, clean layout: white surfaces on a light gray background, one blue brand color, thin gray borders and the system font. Listings without a photo (sellers can skip it) get a light tinted cover with an icon for their category (notes, textbooks, hardware). Shared components such as buttons, cards, inputs and badges are defined in `src/input.css`, and the colors are in `tailwind.config.js`.

---

## Team

Web & Internet Programming Lab, Southeast University.

<!-- Add team member names and IDs here -->
