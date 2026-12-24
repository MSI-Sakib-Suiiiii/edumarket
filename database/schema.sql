-- =====================================================================
-- EduMarket database schema (MySQL 5.7+/8 or MariaDB 10.4+ / XAMPP)
-- Import order: schema.sql, then seed.sql  (or run: npm run db:setup)
-- =====================================================================

DROP DATABASE IF EXISTS edumarket;
CREATE DATABASE edumarket CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE edumarket;

-- ---------------------------------------------------------------------
-- 1. users  (students buy; approved sellers can also sell and tutor; admins moderate)
-- ---------------------------------------------------------------------
CREATE TABLE users (
  id             INT AUTO_INCREMENT PRIMARY KEY,
  name           VARCHAR(100) NOT NULL,
  email          VARCHAR(150) NOT NULL UNIQUE,
  password_hash  VARCHAR(255) NOT NULL,
  student_id     VARCHAR(30)  NULL UNIQUE,
  department     VARCHAR(10)  NOT NULL DEFAULT 'CSE',
  phone          VARCHAR(20)  NULL,
  bio            VARCHAR(300) NULL,
  role           ENUM('student','admin') NOT NULL DEFAULT 'student',
  id_card_path   VARCHAR(255) NULL,
  id_status      ENUM('unverified','pending','verified','rejected') NOT NULL DEFAULT 'unverified',
  seller_status  ENUM('none','pending','approved','rejected','revoked') NOT NULL DEFAULT 'none',  -- every student is a buyer; selling needs an approved seller agreement
  status         ENUM('active','suspended') NOT NULL DEFAULT 'active',
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 2. courses  (the index every listing and tutoring slot hangs off)
-- ---------------------------------------------------------------------
CREATE TABLE courses (
  code        VARCHAR(20)  PRIMARY KEY,
  title       VARCHAR(120) NOT NULL,
  department  VARCHAR(10)  NOT NULL
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 3. listings  (digital notes, textbooks, lab hardware)
-- ---------------------------------------------------------------------
CREATE TABLE listings (
  id             INT AUTO_INCREMENT PRIMARY KEY,
  seller_id      INT NOT NULL,
  course_code    VARCHAR(20) NOT NULL,
  title          VARCHAR(150) NOT NULL,
  description    TEXT NOT NULL,
  category       ENUM('notes','textbook','hardware') NOT NULL,
  item_condition ENUM('new','like_new','good','fair') NULL,
  price          DECIMAL(10,2) NOT NULL,
  stock          INT NULL,                       -- NULL = unlimited (digital notes)
  image_path     VARCHAR(255) NULL,              -- public cover image
  file_path      VARCHAR(255) NULL,              -- private PDF (notes only)
  page_count     INT NULL,
  file_updated_at DATETIME NULL,  -- when the PDF was last uploaded; an admin must review it after this before approval
  status         ENUM('pending','approved','rejected','flagged','sold_out','archived') NOT NULL DEFAULT 'pending',
  admin_note     VARCHAR(255) NULL,
  views          INT NOT NULL DEFAULT 0,
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_listing_seller FOREIGN KEY (seller_id)  REFERENCES users(id)    ON DELETE CASCADE,
  CONSTRAINT fk_listing_course FOREIGN KEY (course_code) REFERENCES courses(code) ON UPDATE CASCADE,
  INDEX idx_listing_status (status),
  INDEX idx_listing_course (course_code),
  INDEX idx_listing_category (category)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 4. inquiries  (public Q&A thread on every listing)
-- ---------------------------------------------------------------------
CREATE TABLE inquiries (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  listing_id   INT NOT NULL,
  user_id      INT NOT NULL,
  question     VARCHAR(500) NOT NULL,
  answer       VARCHAR(1000) NULL,
  answered_at  DATETIME NULL,
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_inq_listing FOREIGN KEY (listing_id) REFERENCES listings(id) ON DELETE CASCADE,
  CONSTRAINT fk_inq_user    FOREIGN KEY (user_id)    REFERENCES users(id)    ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 5. orders + order_items  (multi-item checkout, mock payment)
-- ---------------------------------------------------------------------
CREATE TABLE orders (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  buyer_id        INT NOT NULL,
  total           DECIMAL(10,2) NOT NULL,
  payment_method  ENUM('bkash','nagad','card','cash') NOT NULL,
  payment_ref     VARCHAR(40) NOT NULL,
  status          ENUM('placed','completed','cancelled','disputed') NOT NULL DEFAULT 'placed',
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_order_buyer FOREIGN KEY (buyer_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE order_items (
  id               INT AUTO_INCREMENT PRIMARY KEY,
  order_id         INT NOT NULL,
  listing_id       INT NOT NULL,
  seller_id        INT NOT NULL,
  title_snapshot   VARCHAR(150) NOT NULL,
  price            DECIMAL(10,2) NOT NULL,
  qty              INT NOT NULL DEFAULT 1,
  fulfillment      ENUM('digital','meetup') NOT NULL,
  status           ENUM('unlocked','awaiting_meetup','meetup_confirmed','cancelled') NOT NULL,
  meetup_location  VARCHAR(150) NULL,
  meetup_time      DATETIME NULL,
  confirmed_at     DATETIME NULL,
  handover_code    CHAR(8) NULL,  -- one-time code in the buyer's handover QR
  handover_method  ENUM('qr_scan','code','buyer_button') NULL,  -- how the meetup was confirmed
  CONSTRAINT fk_oi_order   FOREIGN KEY (order_id)   REFERENCES orders(id)   ON DELETE CASCADE,
  CONSTRAINT fk_oi_listing FOREIGN KEY (listing_id) REFERENCES listings(id) ON DELETE CASCADE,
  CONSTRAINT fk_oi_seller  FOREIGN KEY (seller_id)  REFERENCES users(id)    ON DELETE CASCADE,
  INDEX idx_oi_seller (seller_id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 6. reviews  (1-5 stars, only from verified purchases)
-- ---------------------------------------------------------------------
CREATE TABLE reviews (
  id             INT AUTO_INCREMENT PRIMARY KEY,
  listing_id     INT NOT NULL,
  order_item_id  INT NOT NULL UNIQUE,
  reviewer_id    INT NOT NULL,
  rating         TINYINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment        VARCHAR(600) NULL,
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_rev_listing  FOREIGN KEY (listing_id)    REFERENCES listings(id)    ON DELETE CASCADE,
  CONSTRAINT fk_rev_item     FOREIGN KEY (order_item_id) REFERENCES order_items(id) ON DELETE CASCADE,
  CONSTRAINT fk_rev_reviewer FOREIGN KEY (reviewer_id)   REFERENCES users(id)       ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 7. tutoring_slots + tutoring_bookings  (hourly peer tutoring)
-- ---------------------------------------------------------------------
CREATE TABLE tutoring_slots (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  tutor_id     INT NOT NULL,
  course_code  VARCHAR(20) NOT NULL,
  start_time   DATETIME NOT NULL,
  end_time     DATETIME NOT NULL,
  rate         DECIMAL(10,2) NOT NULL,
  mode         ENUM('in_person','online') NOT NULL DEFAULT 'in_person',
  location     VARCHAR(150) NULL,
  status       ENUM('open','booked','cancelled') NOT NULL DEFAULT 'open',
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_slot_tutor  FOREIGN KEY (tutor_id)    REFERENCES users(id)     ON DELETE CASCADE,
  CONSTRAINT fk_slot_course FOREIGN KEY (course_code) REFERENCES courses(code) ON UPDATE CASCADE,
  INDEX idx_slot_start (start_time)
) ENGINE=InnoDB;

CREATE TABLE tutoring_bookings (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  slot_id         INT NOT NULL,
  student_id      INT NOT NULL,
  note            VARCHAR(300) NULL,
  status          ENUM('requested','confirmed','declined','completed','cancelled') NOT NULL DEFAULT 'requested',
  tutor_rating    TINYINT NULL CHECK (tutor_rating BETWEEN 1 AND 5),
  tutor_feedback  VARCHAR(500) NULL,
  rated_at        DATETIME NULL,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_book_slot    FOREIGN KEY (slot_id)    REFERENCES tutoring_slots(id) ON DELETE CASCADE,
  CONSTRAINT fk_book_student FOREIGN KEY (student_id) REFERENCES users(id)          ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 8. wishlist + notifications
-- ---------------------------------------------------------------------
CREATE TABLE wishlist (
  user_id     INT NOT NULL,
  listing_id  INT NOT NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, listing_id),
  CONSTRAINT fk_wish_user    FOREIGN KEY (user_id)    REFERENCES users(id)    ON DELETE CASCADE,
  CONSTRAINT fk_wish_listing FOREIGN KEY (listing_id) REFERENCES listings(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE notifications (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  user_id     INT NOT NULL,
  type        VARCHAR(30) NOT NULL,
  message     VARCHAR(255) NOT NULL,
  link        VARCHAR(255) NULL,
  is_read     TINYINT(1) NOT NULL DEFAULT 0,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_notif_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_notif_user (user_id, is_read)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 9. conversations + members + messages  (real-time chat, like a messenger)
--    direct: two people (user_a/user_b keep each pair unique)
--    group:  created by an admin, e.g. a dispute chat with the buyer and the seller
-- ---------------------------------------------------------------------
CREATE TABLE conversations (
  id               INT AUTO_INCREMENT PRIMARY KEY,
  type             ENUM('direct','group') NOT NULL DEFAULT 'direct',
  title            VARCHAR(150) NULL,       -- group chats only
  user_a           INT NULL,                -- direct chats only: always the smaller user id
  user_b           INT NULL,
  listing_id       INT NULL,                -- the listing the chat was last about
  report_id        INT NULL,                -- dispute chat opened from this report
  created_by       INT NULL,
  closed_at        DATETIME NULL,           -- an admin closed the group, it is read-only
  last_message_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_pair (user_a, user_b),
  UNIQUE KEY uq_report (report_id),
  CONSTRAINT fk_conv_a       FOREIGN KEY (user_a)     REFERENCES users(id)    ON DELETE CASCADE,
  CONSTRAINT fk_conv_b       FOREIGN KEY (user_b)     REFERENCES users(id)    ON DELETE CASCADE,
  CONSTRAINT fk_conv_listing FOREIGN KEY (listing_id) REFERENCES listings(id) ON DELETE SET NULL,
  CONSTRAINT fk_conv_creator FOREIGN KEY (created_by) REFERENCES users(id)    ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE conversation_members (
  conversation_id  INT NOT NULL,
  user_id          INT NOT NULL,
  last_read_id     INT NOT NULL DEFAULT 0,  -- id of the last message this member has seen
  joined_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (conversation_id, user_id),
  CONSTRAINT fk_cm_conv FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
  CONSTRAINT fk_cm_user FOREIGN KEY (user_id)         REFERENCES users(id)         ON DELETE CASCADE,
  INDEX idx_cm_user (user_id)
) ENGINE=InnoDB;

CREATE TABLE messages (
  id               INT AUTO_INCREMENT PRIMARY KEY,
  conversation_id  INT NOT NULL,
  sender_id        INT NULL,                -- NULL for system notes ("Admin added Rafi")
  kind             ENUM('text','system') NOT NULL DEFAULT 'text',
  body             VARCHAR(1000) NOT NULL,
  created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_msg_conv   FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
  CONSTRAINT fk_msg_sender FOREIGN KEY (sender_id)       REFERENCES users(id)         ON DELETE CASCADE,
  INDEX idx_msg_conv (conversation_id, id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 10. reports  (report a listing or user, or open an order dispute)
-- ---------------------------------------------------------------------
CREATE TABLE reports (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  reporter_id     INT NOT NULL,
  target_type     ENUM('listing','user','order_item') NOT NULL,
  target_id       INT NOT NULL,
  reason          ENUM('scam','wrong_item','not_delivered','poor_quality','copyright','abusive','other') NOT NULL,
  details         VARCHAR(1000) NULL,
  status          ENUM('open','resolved','dismissed') NOT NULL DEFAULT 'open',
  admin_response  VARCHAR(500) NULL,
  resolved_by     INT NULL,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  resolved_at     DATETIME NULL,
  CONSTRAINT fk_rep_reporter FOREIGN KEY (reporter_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_rep_admin    FOREIGN KEY (resolved_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_rep_status (status)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 11. seller_applications  (the signed seller agreement, reviewed by an admin)
-- ---------------------------------------------------------------------
CREATE TABLE seller_applications (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  user_id         INT NOT NULL,
  signature_name  VARCHAR(100) NOT NULL,          -- full name typed as the signature
  phone           VARCHAR(20)  NOT NULL,
  sells           VARCHAR(60)  NOT NULL,          -- comma list: notes,textbook,hardware,tutoring
  about           VARCHAR(500) NULL,
  terms_version   VARCHAR(10)  NOT NULL,
  review_consent  TINYINT(1)   NOT NULL DEFAULT 0,  -- seller allows admins to open uploaded files for review
  status          ENUM('pending','approved','rejected','revoked') NOT NULL DEFAULT 'pending',
  admin_note      VARCHAR(255) NULL,
  reviewed_by     INT NULL,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_at     DATETIME NULL,
  CONSTRAINT fk_sa_user  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_sa_admin FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_sa_status (status)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 12. file_reviews  (every time an admin opens an uploaded notes file)
-- ---------------------------------------------------------------------
CREATE TABLE file_reviews (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  listing_id  INT NOT NULL,
  admin_id    INT NOT NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_fr_listing FOREIGN KEY (listing_id) REFERENCES listings(id) ON DELETE CASCADE,
  CONSTRAINT fk_fr_admin   FOREIGN KEY (admin_id)   REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_fr_listing (listing_id, created_at)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------- uploads
-- Used when FILE_STORAGE=db (the default in production). See server/utils/storage.js.
CREATE TABLE files (
  path        VARCHAR(255) NOT NULL PRIMARY KEY,
  mime        VARCHAR(100) NOT NULL,
  size        INT UNSIGNED NOT NULL,
  data        LONGBLOB NOT NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- ---------------------------------------------------------- web push
-- App-wide settings (the VAPID key pair for web push is generated once and kept here).
CREATE TABLE app_settings (
  name        VARCHAR(100) NOT NULL PRIMARY KEY,
  value       TEXT NOT NULL,
  updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- Each browser that turned on notifications. See server/utils/push.js.
CREATE TABLE push_subscriptions (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  user_id     INT NOT NULL,
  endpoint    VARCHAR(500) NOT NULL,
  p256dh      VARCHAR(200) NOT NULL,
  auth        VARCHAR(100) NOT NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_push_endpoint (endpoint),
  CONSTRAINT fk_push_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;
