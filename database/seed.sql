-- =====================================================================
-- EduMarket demo data. Import AFTER schema.sql.
-- Demo passwords:  admin = Admin@123   every student = Student@123
-- Dates are relative to NOW() so the demo always looks fresh.
-- =====================================================================
USE edumarket;

-- ---------------------------------------------------------------- users
INSERT INTO users (id, name, email, password_hash, student_id, department, phone, bio, role, id_card_path, id_status, status, created_at) VALUES
(1, 'EduMarket Admin', 'admin@edumarket.test',  '$2b$10$NV0ezc2mcvqfvnzttwZM5um9iv53q95q71fMM71qqV7mtdPpI6yXe', NULL,             'CSE', NULL,          'Platform moderator.', 'admin',   NULL, 'verified', 'active', NOW() - INTERVAL 200 DAY),
(2, 'Rafi Ahmed',      'rafi@edumarket.test',   '$2b$10$R0kPxLEdsNZAL.judlw6POxKX6ln...WrDRuTMoa4Hw9GNLOzVT8C', '2022000000101', 'CSE', '01700000101', 'Final year CSE. I sell my own neat handwritten notes and old lab kits.', 'student', 'seed/ids/sample-id.svg', 'verified', 'active', NOW() - INTERVAL 190 DAY),
(3, 'Nusrat Jahan',    'nusrat@edumarket.test', '$2b$10$R0kPxLEdsNZAL.judlw6POxKX6ln...WrDRuTMoa4Hw9GNLOzVT8C', '2024000000202', 'CSE', '01700000202', '2nd year CSE, always hunting for good notes.', 'student', 'seed/ids/sample-id.svg', 'verified', 'active', NOW() - INTERVAL 180 DAY),
(4, 'Tanvir Hasan',    'tanvir@edumarket.test', '$2b$10$R0kPxLEdsNZAL.judlw6POxKX6ln...WrDRuTMoa4Hw9GNLOzVT8C', '2021000000303', 'CSE', '01700000303', 'Peer tutor for Algorithms, ML and Embedded. CGPA 3.9.', 'student', 'seed/ids/sample-id.svg', 'verified', 'active', NOW() - INTERVAL 185 DAY),
(5, 'Mim Akter',       'mim@edumarket.test',    '$2b$10$R0kPxLEdsNZAL.judlw6POxKX6ln...WrDRuTMoa4Hw9GNLOzVT8C', '2025000000404', 'EEE', '01700000404', 'New here, EEE 1st year.', 'student', 'seed/ids/sample-id.svg', 'pending', 'active', NOW() - INTERVAL 40 DAY),
(6, 'Farhan Kabir',    'farhan@edumarket.test', '$2b$10$R0kPxLEdsNZAL.judlw6POxKX6ln...WrDRuTMoa4Hw9GNLOzVT8C', '2023000000505', 'BBA', '01700000505', 'BBA 3rd year. Selling textbooks I no longer need.', 'student', 'seed/ids/sample-id.svg', 'verified', 'active', NOW() - INTERVAL 150 DAY),
(7, 'Sadia Islam',     'sadia@edumarket.test',  '$2b$10$R0kPxLEdsNZAL.judlw6POxKX6ln...WrDRuTMoa4Hw9GNLOzVT8C', '2024000000606', 'CSE', '01700000606', NULL, 'student', 'seed/ids/sample-id.svg', 'verified', 'active', NOW() - INTERVAL 160 DAY);

-- -------------------------------------------------------------- courses
INSERT INTO courses (code, title, department) VALUES
('CSE 111',  'Structured Programming', 'CSE'),
('CSE 121',  'Data Structures', 'CSE'),
('CSE 211',  'Algorithms', 'CSE'),
('CSE 221',  'Database Systems', 'CSE'),
('CSE 231',  'Digital Logic Design', 'CSE'),
('CSE 281',  'Theory of Computing', 'CSE'),
('CSE 311',  'Operating Systems', 'CSE'),
('CSE 321',  'Computer Networks', 'CSE'),
('CSE 341',  'Web & Internet Programming', 'CSE'),
('CSE 381',  'Introduction to Embedded Systems', 'CSE'),
('CSE 382',  'Embedded Systems Lab', 'CSE'),
('CSE 4111', 'Machine Learning', 'CSE'),
('EEE 101',  'Basic Electrical Engineering', 'EEE'),
('EEE 201',  'Electronic Circuits', 'EEE'),
('MAT 111',  'Calculus I', 'MAT'),
('PHY 111',  'Physics I', 'PHY'),
('ENG 101',  'English Composition', 'ENG'),
('BUS 101',  'Principles of Management', 'BBA'),
('ACT 201',  'Financial Accounting', 'BBA');

-- ------------------------------------------------------------- listings
INSERT INTO listings (id, seller_id, course_code, title, description, category, item_condition, price, stock, image_path, file_path, page_count, status, admin_note, views, created_at) VALUES
(1, 2, 'CSE 221', 'Database Systems: Complete Notes (Mid + Final)', 'Clean, typed-up notes covering ER modelling, relational algebra, SQL joins, normalization up to BCNF, transactions and indexing. Every topic ends with a solved past question.', 'notes', NULL, 150.00, NULL, 'seed/images/cse221-dbms.jpg', 'seed/notes/cse221-dbms.pdf', 6, 'approved', NULL, 214, NOW() - INTERVAL 170 DAY),
(2, 4, 'CSE 211', 'Algorithms: Solved Past Questions 2019 to 2025', 'Step-by-step solutions to seven years of mid and final questions: divide and conquer, greedy, DP, graph algorithms and complexity. Includes recurrence-tree diagrams.', 'notes', NULL, 200.00, NULL, 'seed/images/cse211-algo.jpg', 'seed/notes/cse211-algo.pdf', 6, 'approved', NULL, 188, NOW() - INTERVAL 160 DAY),
(3, 2, 'CSE 281', 'Theory of Computing: DFA, NFA and Regex Notes', 'Short, exam-focused notes with the full formal definitions, worked DFA constructions, NFA to DFA subset construction and regex conversions.', 'notes', NULL, 120.00, NULL, 'seed/images/cse281-toc.jpg', 'seed/notes/cse281-toc.pdf', 6, 'approved', NULL, 241, NOW() - INTERVAL 165 DAY),
(4, 4, 'CSE 381', 'Embedded Systems Lecture Summary (AVR + Arduino)', 'Lecture-by-lecture summary: microcontroller architecture, GPIO, timers, interrupts, ADC, serial protocols (UART, I2C, SPI) with Arduino code snippets.', 'notes', NULL, 180.00, NULL, 'seed/images/cse381-embedded.jpg', 'seed/notes/cse381-embedded.pdf', 6, 'approved', NULL, 96, NOW() - INTERVAL 60 DAY),
(5, 2, 'MAT 111', 'Calculus I Formula Sheet + Worked Examples', 'Limits, derivatives, applications of derivatives and integration techniques on one formula sheet, followed by 40 worked examples.', 'notes', NULL, 90.00, NULL, 'seed/images/mat111-calculus.jpg', 'seed/notes/mat111-calculus.pdf', 6, 'approved', NULL, 132, NOW() - INTERVAL 140 DAY),
(6, 4, 'CSE 4111', 'Machine Learning: PCA and Regression Notes', 'Intuition first, then the math: covariance, eigen decomposition, PCA step by step, linear and logistic regression, gradient descent. Matches the Week 1 to 6 slides.', 'notes', NULL, 220.00, NULL, 'seed/images/cse4111-ml.jpg', 'seed/notes/cse4111-ml.pdf', 6, 'approved', NULL, 77, NOW() - INTERVAL 25 DAY),
(7, 2, 'CSE 221', 'Database System Concepts, 7th Ed. (Silberschatz)', 'Original print. A few pencil marks in chapter 6, otherwise like new. Cover has no tears.', 'textbook', 'like_new', 650.00, 1, 'seed/images/book-db-concepts.jpg', NULL, NULL, 'approved', NULL, 158, NOW() - INTERVAL 90 DAY),
(8, 4, 'CSE 211', 'Introduction to Algorithms (CLRS), 3rd Ed.', 'Hardcover, good condition. Some highlighting in the DP and graph chapters which honestly helps.', 'textbook', 'good', 900.00, 1, 'seed/images/book-algorithms.jpg', NULL, NULL, 'approved', NULL, 203, NOW() - INTERVAL 80 DAY),
(9, 6, 'BUS 101', 'Principles of Management (Robbins), 14th Ed.', 'Two copies available. Clean pages, slightly bent corners.', 'textbook', 'good', 450.00, 1, 'seed/images/book-management.jpg', NULL, NULL, 'approved', NULL, 64, NOW() - INTERVAL 75 DAY),
(10, 6, 'ACT 201', 'Financial Accounting (Weygandt), 11th Ed.', 'Used for one semester. Notes written in the margins of chapters 2 to 5.', 'textbook', 'fair', 500.00, 1, 'seed/images/book-accounting.jpg', NULL, NULL, 'approved', NULL, 41, NOW() - INTERVAL 50 DAY),
(11, 4, 'CSE 382', 'Arduino Uno R3 + USB Cable', 'Genuine-clone Uno R3 used for one lab semester. Tested and working, comes with a 1 m USB cable.', 'hardware', 'like_new', 850.00, 1, 'seed/images/arduino-uno.jpg', NULL, NULL, 'approved', NULL, 176, NOW() - INTERVAL 45 DAY),
(12, 2, 'EEE 101', 'Digital Multimeter DT-830B', 'Works perfectly, new battery installed. Probes included.', 'hardware', 'good', 450.00, 0, 'seed/images/multimeter.jpg', NULL, NULL, 'sold_out', NULL, 88, NOW() - INTERVAL 40 DAY),
(13, 2, 'CSE 231', 'Breadboard + 120 Jumper Wires + LED Kit', 'Half-size 400-point breadboard, 120 jumper wires and 50 assorted LEDs and resistors. Perfect for DLD lab.', 'hardware', 'new', 380.00, 1, 'seed/images/breadboard-kit.jpg', NULL, NULL, 'approved', NULL, 121, NOW() - INTERVAL 100 DAY),
(14, 2, 'PHY 111', 'Fundamentals of Physics (Halliday), 10th Ed.', 'Good condition. Sold to a junior already.', 'textbook', 'good', 700.00, 0, 'seed/images/book-physics.jpg', NULL, NULL, 'sold_out', NULL, 99, NOW() - INTERVAL 110 DAY),
(15, 2, 'CSE 311', 'Operating Systems: Scheduling and Deadlock Notes', 'Process scheduling algorithms with Gantt charts, Banker''s algorithm and deadlock detection examples.', 'notes', NULL, 130.00, NULL, 'seed/images/cse311-os.jpg', 'seed/notes/cse311-os.pdf', 6, 'pending', NULL, 0, NOW() - INTERVAL 1 DAY),
(16, 6, 'CSE 382', 'ESP32 Dev Board (WiFi + BLE)', 'Brand new, still in the anti-static bag. Bought two by mistake.', 'hardware', 'new', 650.00, 1, 'seed/images/esp32-devboard.jpg', NULL, NULL, 'pending', NULL, 0, NOW() - INTERVAL 2 DAY),
(17, 2, 'CSE 321', 'Computer Networks Class Notes', 'Scanned notes from the whole semester.', 'notes', NULL, 100.00, NULL, 'seed/images/cse321-networks.jpg', 'seed/notes/cse321-networks.pdf', 6, 'rejected', 'The scan is blurry on most pages. Please upload a clearer PDF.', 0, NOW() - INTERVAL 8 DAY);

-- ------------------------------------------------------------ inquiries
INSERT INTO inquiries (listing_id, user_id, question, answer, answered_at, created_at) VALUES
(1, 7, 'Do these notes follow the Fall 2026 syllabus?', 'Yes, I updated them this semester. Indexing and transactions are included.', NOW() - INTERVAL 118 DAY, NOW() - INTERVAL 119 DAY),
(7, 3, 'Is there any highlighting inside the book?', 'Only light pencil marks in chapter 6, they can be erased.', NOW() - INTERVAL 20 DAY, NOW() - INTERVAL 21 DAY),
(8, 7, 'Can you meet at the permanent campus on Tuesday?', 'Sure, after 2 PM near the library gate works for me.', NOW() - INTERVAL 9 DAY, NOW() - INTERVAL 10 DAY),
(11, 5, 'Does it come with the original box?', NULL, NULL, NOW() - INTERVAL 2 DAY);

-- --------------------------------------------------------------- orders
INSERT INTO orders (id, buyer_id, total, payment_method, payment_ref, status, created_at) VALUES
(1, 3, 120.00, 'bkash', 'EM-MOCK-1A2B3C', 'completed', NOW() - INTERVAL 150 DAY),
(2, 7, 240.00, 'nagad', 'EM-MOCK-4D5E6F', 'completed', NOW() - INTERVAL 120 DAY),
(3, 3, 580.00, 'bkash', 'EM-MOCK-7G8H9J', 'completed', NOW() - INTERVAL 95 DAY),
(4, 7, 700.00, 'cash',  'EM-MOCK-K1L2M3', 'completed', NOW() - INTERVAL 70 DAY),
(5, 3, 150.00, 'card',  'EM-MOCK-N4P5Q6', 'completed', NOW() - INTERVAL 45 DAY),
(6, 5, 300.00, 'bkash', 'EM-MOCK-R7S8T9', 'completed', NOW() - INTERVAL 30 DAY),
(7, 7, 850.00, 'cash',  'EM-MOCK-U1V2W3', 'completed', NOW() - INTERVAL 20 DAY),
(8, 3, 450.00, 'bkash', 'EM-MOCK-X4Y5Z6', 'placed',    NOW() - INTERVAL 10 DAY),
(9, 7, 670.00, 'nagad', 'EM-MOCK-A7B8C9', 'disputed',  NOW() - INTERVAL 5 DAY),
(10, 5, 380.00, 'cash', 'EM-MOCK-D1E2F3', 'placed',    NOW() - INTERVAL 3 DAY);

INSERT INTO order_items (id, order_id, listing_id, seller_id, title_snapshot, price, qty, fulfillment, status, meetup_location, meetup_time, confirmed_at) VALUES
(1, 1, 3, 2, 'Theory of Computing: DFA, NFA and Regex Notes', 120.00, 1, 'digital', 'unlocked', NULL, NULL, NULL),
(2, 2, 1, 2, 'Database Systems: Complete Notes (Mid + Final)', 150.00, 1, 'digital', 'unlocked', NULL, NULL, NULL),
(3, 2, 5, 2, 'Calculus I Formula Sheet + Worked Examples', 90.00, 1, 'digital', 'unlocked', NULL, NULL, NULL),
(4, 3, 2, 4, 'Algorithms: Solved Past Questions 2019 to 2025', 200.00, 1, 'digital', 'unlocked', NULL, NULL, NULL),
(5, 3, 13, 2, 'Breadboard + 120 Jumper Wires + LED Kit', 380.00, 1, 'meetup', 'meetup_confirmed', 'Main building lobby', NOW() - INTERVAL 93 DAY, NOW() - INTERVAL 93 DAY),
(6, 4, 14, 2, 'Fundamentals of Physics (Halliday), 10th Ed.', 700.00, 1, 'meetup', 'meetup_confirmed', 'Library gate', NOW() - INTERVAL 68 DAY, NOW() - INTERVAL 68 DAY),
(7, 5, 1, 2, 'Database Systems: Complete Notes (Mid + Final)', 150.00, 1, 'digital', 'unlocked', NULL, NULL, NULL),
(8, 6, 4, 4, 'Embedded Systems Lecture Summary (AVR + Arduino)', 180.00, 1, 'digital', 'unlocked', NULL, NULL, NULL),
(9, 6, 3, 2, 'Theory of Computing: DFA, NFA and Regex Notes', 120.00, 1, 'digital', 'unlocked', NULL, NULL, NULL),
(10, 7, 11, 4, 'Arduino Uno R3 + USB Cable', 850.00, 1, 'meetup', 'meetup_confirmed', 'Lab 501, 5th floor', NOW() - INTERVAL 18 DAY, NOW() - INTERVAL 18 DAY),
(11, 8, 12, 2, 'Digital Multimeter DT-830B', 450.00, 1, 'meetup', 'awaiting_meetup', 'Library gate, permanent campus', DATE(NOW()) + INTERVAL 2 DAY + INTERVAL 14 HOUR, NULL),
(12, 9, 6, 4, 'Machine Learning: PCA and Regression Notes', 220.00, 1, 'digital', 'unlocked', NULL, NULL, NULL),
(13, 9, 9, 6, 'Principles of Management (Robbins), 14th Ed.', 450.00, 1, 'meetup', 'awaiting_meetup', NULL, NULL, NULL),
(14, 10, 13, 2, 'Breadboard + 120 Jumper Wires + LED Kit', 380.00, 1, 'meetup', 'awaiting_meetup', NULL, NULL, NULL);

-- -------------------------------------------------------------- reviews
INSERT INTO reviews (listing_id, order_item_id, reviewer_id, rating, comment, created_at) VALUES
(3, 1, 3, 5, 'Saved my ToC mid. The subset construction example is gold.', NOW() - INTERVAL 140 DAY),
(1, 2, 7, 4, 'Very complete. Wish there were more SQL practice problems.', NOW() - INTERVAL 110 DAY),
(2, 4, 3, 5, 'Exactly what the title says. Every solution is explained.', NOW() - INTERVAL 90 DAY),
(13, 5, 3, 4, 'Kit was complete and the seller was on time.', NOW() - INTERVAL 92 DAY),
(14, 6, 7, 5, 'Book in great shape, smooth meetup.', NOW() - INTERVAL 67 DAY),
(1, 7, 3, 5, 'Best DBMS notes on campus, honestly.', NOW() - INTERVAL 40 DAY),
(11, 10, 7, 4, 'Board works fine. Cable is a bit short.', NOW() - INTERVAL 17 DAY);

-- --------------------------------------------------------- tutoring
INSERT INTO tutoring_slots (id, tutor_id, course_code, start_time, end_time, rate, mode, location, status, created_at) VALUES
(1, 4, 'CSE 211',  DATE(NOW()) + INTERVAL 1 DAY + INTERVAL 15 HOUR, DATE(NOW()) + INTERVAL 1 DAY + INTERVAL 16 HOUR, 300.00, 'in_person', 'Library discussion room 2', 'open', NOW() - INTERVAL 3 DAY),
(2, 4, 'CSE 211',  DATE(NOW()) + INTERVAL 2 DAY + INTERVAL 17 HOUR, DATE(NOW()) + INTERVAL 2 DAY + INTERVAL 18 HOUR, 300.00, 'online', 'EduMarket video call', 'open', NOW() - INTERVAL 3 DAY),
(3, 4, 'CSE 4111', DATE(NOW()) + INTERVAL 3 DAY + INTERVAL 16 HOUR, DATE(NOW()) + INTERVAL 3 DAY + INTERVAL 17 HOUR, 350.00, 'in_person', 'Lab 501, 5th floor', 'booked', NOW() - INTERVAL 3 DAY),
(4, 2, 'CSE 221',  DATE(NOW()) + INTERVAL 2 DAY + INTERVAL 14 HOUR, DATE(NOW()) + INTERVAL 2 DAY + INTERVAL 15 HOUR, 250.00, 'in_person', 'Cafeteria, 2nd floor', 'open', NOW() - INTERVAL 2 DAY),
(5, 2, 'CSE 221',  DATE(NOW()) + INTERVAL 4 DAY + INTERVAL 11 HOUR, DATE(NOW()) + INTERVAL 4 DAY + INTERVAL 12 HOUR, 250.00, 'online', 'EduMarket video call', 'open', NOW() - INTERVAL 2 DAY),
(6, 4, 'CSE 381',  DATE(NOW()) + INTERVAL 5 DAY + INTERVAL 15 HOUR, DATE(NOW()) + INTERVAL 5 DAY + INTERVAL 16 HOUR + INTERVAL 30 MINUTE, 350.00, 'in_person', 'Embedded lab', 'open', NOW() - INTERVAL 1 DAY),
(7, 4, 'CSE 211',  DATE(NOW()) - INTERVAL 6 DAY + INTERVAL 15 HOUR, DATE(NOW()) - INTERVAL 6 DAY + INTERVAL 16 HOUR, 300.00, 'in_person', 'Library discussion room 2', 'booked', NOW() - INTERVAL 10 DAY),
(8, 2, 'CSE 281',  DATE(NOW()) - INTERVAL 3 DAY + INTERVAL 12 HOUR, DATE(NOW()) - INTERVAL 3 DAY + INTERVAL 13 HOUR, 250.00, 'in_person', 'Room 703', 'booked', NOW() - INTERVAL 8 DAY),
(9, 4, 'CSE 4111', DATE(NOW()) + INTERVAL 1 DAY + INTERVAL 18 HOUR, DATE(NOW()) + INTERVAL 1 DAY + INTERVAL 19 HOUR, 350.00, 'online', 'EduMarket video call', 'booked', NOW() - INTERVAL 4 DAY),
(10, 2, 'CSE 221', DATE(NOW()) + INTERVAL 6 DAY + INTERVAL 10 HOUR, DATE(NOW()) + INTERVAL 6 DAY + INTERVAL 11 HOUR, 250.00, 'in_person', 'Library discussion room 1', 'open', NOW() - INTERVAL 1 DAY),
-- happening right now, so the video room can be tried straight after db:setup (Tanvir and Nusrat)
(11, 4, 'CSE 211', NOW() - INTERVAL 5 MINUTE, NOW() + INTERVAL 55 MINUTE, 300.00, 'online', 'EduMarket video call', 'booked', NOW() - INTERVAL 2 DAY);

INSERT INTO tutoring_bookings (id, slot_id, student_id, note, status, tutor_rating, tutor_feedback, rated_at, created_at) VALUES
(1, 3, 3, 'Need help with the PCA derivation before the CT.', 'requested', NULL, NULL, NULL, NOW() - INTERVAL 1 DAY),
(2, 7, 7, 'Dynamic programming, especially knapsack.', 'completed', 5, 'Explained DP really clearly with drawings. Highly recommend.', NOW() - INTERVAL 5 DAY, NOW() - INTERVAL 9 DAY),
(3, 8, 3, 'DFA minimization.', 'completed', NULL, NULL, NULL, NOW() - INTERVAL 7 DAY),
(4, 9, 7, 'Logistic regression and gradient descent.', 'confirmed', NULL, NULL, NULL, NOW() - INTERVAL 3 DAY),
(5, 11, 3, 'Recurrence trees, I keep getting the levels wrong.', 'confirmed', NULL, NULL, NULL, NOW() - INTERVAL 2 DAY);

-- ------------------------------------------------------------- wishlist
INSERT INTO wishlist (user_id, listing_id, created_at) VALUES
(3, 7, NOW() - INTERVAL 12 DAY),
(3, 11, NOW() - INTERVAL 6 DAY),
(7, 8, NOW() - INTERVAL 11 DAY),
(5, 2, NOW() - INTERVAL 4 DAY);

-- -------------------------------------------------------- notifications
INSERT INTO notifications (user_id, type, message, link, is_read, created_at) VALUES
(3, 'meetup',  'Rafi Ahmed set a meetup for "Digital Multimeter DT-830B".', '/dashboard.html#orders', 0, NOW() - INTERVAL 9 DAY),
(3, 'booking', 'Your tutoring session for CSE 281 is marked complete. Rate your tutor.', '/dashboard.html#bookings', 0, NOW() - INTERVAL 2 DAY),
(4, 'booking', 'Nusrat Jahan requested your CSE 4111 slot.', '/dashboard.html#tutoring', 0, NOW() - INTERVAL 1 DAY),
(4, 'sale',    'You sold "Machine Learning: PCA and Regression Notes".', '/dashboard.html#sales', 1, NOW() - INTERVAL 5 DAY),
(2, 'sale',    'New order for "Breadboard + 120 Jumper Wires + LED Kit". Set a meetup.', '/dashboard.html#sales', 0, NOW() - INTERVAL 3 DAY),
(2, 'question','Someone asked a question on "Database Systems: Complete Notes".', '/listing.html?id=1', 1, NOW() - INTERVAL 119 DAY),
(6, 'dispute', 'A buyer opened a dispute on "Principles of Management (Robbins), 14th Ed.".', '/dashboard.html#sales', 0, NOW() - INTERVAL 1 DAY),
(5, 'listing', 'Your listing "Computer Networks Class Notes" was not approved.', '/dashboard.html#listings', 0, NOW() - INTERVAL 7 DAY);

-- ----------------------------------------------------------------- chat
INSERT INTO conversations (id, type, user_a, user_b, listing_id, created_by, last_message_at, created_at) VALUES
(1, 'direct', 2, 3, 12, 3, NOW() - INTERVAL 9 DAY, NOW() - INTERVAL 10 DAY),
(2, 'direct', 3, 4, 11, 3, NOW() - INTERVAL 6 DAY, NOW() - INTERVAL 6 DAY),
(3, 'direct', 1, 5, NULL, 1, NOW() - INTERVAL 3 HOUR, NOW() - INTERVAL 3 HOUR);

INSERT INTO messages (id, conversation_id, sender_id, body, created_at) VALUES
(1, 1, 3, 'Hi! I just ordered the multimeter. When can we meet?', NOW() - INTERVAL 10 DAY),
(2, 1, 2, 'Thanks! I set the meetup at the library gate, 2 PM. Works?', NOW() - INTERVAL 9 DAY - INTERVAL 2 HOUR),
(3, 1, 3, 'Perfect, see you there.', NOW() - INTERVAL 9 DAY),
(4, 2, 3, 'Is the Arduino still available? Can you hold it till Sunday?', NOW() - INTERVAL 6 DAY - INTERVAL 1 HOUR),
(5, 2, 4, 'It is. I can hold it till Sunday evening.', NOW() - INTERVAL 6 DAY),
(6, 3, 1, 'Hi Mim, I am checking your student ID. The photo is a little dark. Is your student ID number 2025000000404?', NOW() - INTERVAL 3 HOUR);

-- who is in each chat, and the last message each person has read
INSERT INTO conversation_members (conversation_id, user_id, last_read_id, joined_at) VALUES
(1, 2, 3, NOW() - INTERVAL 10 DAY), (1, 3, 3, NOW() - INTERVAL 10 DAY),
(2, 3, 4, NOW() - INTERVAL 6 DAY),  (2, 4, 5, NOW() - INTERVAL 6 DAY),
(3, 1, 6, NOW() - INTERVAL 3 HOUR), (3, 5, 0, NOW() - INTERVAL 3 HOUR);

-- -------------------------------------------------------------- reports
INSERT INTO reports (reporter_id, target_type, target_id, reason, details, status, admin_response, resolved_by, created_at, resolved_at) VALUES
(7, 'order_item', 13, 'not_delivered', 'Paid five days ago, the seller has not set a meetup or replied.', 'open', NULL, NULL, NOW() - INTERVAL 1 DAY, NULL),
(5, 'listing', 5, 'poor_quality', 'Two pages of the formula sheet look cut off at the bottom.', 'open', NULL, NULL, NOW() - INTERVAL 2 DAY, NULL),
(3, 'user', 6, 'abusive', 'Seller replied rudely when I asked for a discount.', 'dismissed', 'We reviewed the chat and found no abusive language. Please keep negotiations polite.', 1, NOW() - INTERVAL 30 DAY, NOW() - INTERVAL 28 DAY);

-- ------------------------------------------------------- seller agreements
-- Rafi, Tanvir and Farhan are approved sellers. Sadia's request waits for the admin.
-- Nusrat and Mim are buyers only.
INSERT INTO seller_applications (user_id, signature_name, phone, sells, about, terms_version, review_consent, status, admin_note, reviewed_by, created_at, reviewed_at) VALUES
(2, 'Rafi Ahmed',   '01700000101', 'notes,hardware,tutoring', 'Final year CSE. I sell my own handwritten notes and lab kits I no longer use.', 'v2', 1, 'approved', NULL, 1, NOW() - INTERVAL 199 DAY, NOW() - INTERVAL 198 DAY),
(4, 'Tanvir Hasan', '01700000303', 'notes,hardware,tutoring', 'Peer tutor for Algorithms, ML and Embedded Systems.', 'v2', 1, 'approved', NULL, 1, NOW() - INTERVAL 179 DAY, NOW() - INTERVAL 178 DAY),
(6, 'Farhan Kabir', '01700000505', 'textbook', 'Selling BBA textbooks from previous semesters.', 'v2', 1, 'approved', NULL, 1, NOW() - INTERVAL 149 DAY, NOW() - INTERVAL 148 DAY),
(7, 'Sadia Islam',  '01700000606', 'notes,textbook', 'I want to sell my CSE 1st year notes and two textbooks.', 'v2', 1, 'pending', NULL, NULL, NOW() - INTERVAL 1 DAY, NULL);

UPDATE users SET seller_status = 'approved' WHERE id IN (2, 4, 6);
UPDATE users SET seller_status = 'pending' WHERE id = 7;
