-- Pictures for the demo listings. They ship in storage/seed/images; the notes
-- pictures show the first page of each demo PDF. Only demo rows that still have
-- no picture are touched (matched by id and title), so real uploads are left alone.
UPDATE listings SET image_path = 'seed/images/cse221-dbms.jpg' WHERE id = 1 AND title = 'Database Systems: Complete Notes (Mid + Final)' AND image_path IS NULL;
UPDATE listings SET image_path = 'seed/images/cse211-algo.jpg' WHERE id = 2 AND title = 'Algorithms: Solved Past Questions 2019 to 2025' AND image_path IS NULL;
UPDATE listings SET image_path = 'seed/images/cse281-toc.jpg' WHERE id = 3 AND title = 'Theory of Computing: DFA, NFA and Regex Notes' AND image_path IS NULL;
UPDATE listings SET image_path = 'seed/images/cse381-embedded.jpg' WHERE id = 4 AND title = 'Embedded Systems Lecture Summary (AVR + Arduino)' AND image_path IS NULL;
UPDATE listings SET image_path = 'seed/images/mat111-calculus.jpg' WHERE id = 5 AND title = 'Calculus I Formula Sheet + Worked Examples' AND image_path IS NULL;
UPDATE listings SET image_path = 'seed/images/cse4111-ml.jpg' WHERE id = 6 AND title = 'Machine Learning: PCA and Regression Notes' AND image_path IS NULL;
UPDATE listings SET image_path = 'seed/images/book-db-concepts.jpg' WHERE id = 7 AND title = 'Database System Concepts, 7th Ed. (Silberschatz)' AND image_path IS NULL;
UPDATE listings SET image_path = 'seed/images/book-algorithms.jpg' WHERE id = 8 AND title = 'Introduction to Algorithms (CLRS), 3rd Ed.' AND image_path IS NULL;
UPDATE listings SET image_path = 'seed/images/book-management.jpg' WHERE id = 9 AND title = 'Principles of Management (Robbins), 14th Ed.' AND image_path IS NULL;
UPDATE listings SET image_path = 'seed/images/book-accounting.jpg' WHERE id = 10 AND title = 'Financial Accounting (Weygandt), 11th Ed.' AND image_path IS NULL;
UPDATE listings SET image_path = 'seed/images/arduino-uno.jpg' WHERE id = 11 AND title = 'Arduino Uno R3 + USB Cable' AND image_path IS NULL;
UPDATE listings SET image_path = 'seed/images/multimeter.jpg' WHERE id = 12 AND title = 'Digital Multimeter DT-830B' AND image_path IS NULL;
UPDATE listings SET image_path = 'seed/images/breadboard-kit.jpg' WHERE id = 13 AND title = 'Breadboard + 120 Jumper Wires + LED Kit' AND image_path IS NULL;
UPDATE listings SET image_path = 'seed/images/book-physics.jpg' WHERE id = 14 AND title = 'Fundamentals of Physics (Halliday), 10th Ed.' AND image_path IS NULL;
UPDATE listings SET image_path = 'seed/images/cse311-os.jpg' WHERE id = 15 AND title = 'Operating Systems: Scheduling and Deadlock Notes' AND image_path IS NULL;
UPDATE listings SET image_path = 'seed/images/esp32-devboard.jpg' WHERE id = 16 AND title = 'ESP32 Dev Board (WiFi + BLE)' AND image_path IS NULL;
UPDATE listings SET image_path = 'seed/images/cse321-networks.jpg' WHERE id = 17 AND title = 'Computer Networks Class Notes' AND image_path IS NULL;

-- The rejected Computer Networks demo listing gets its own notes file.
UPDATE listings SET file_path = 'seed/notes/cse321-networks.pdf'
  WHERE id = 17 AND title = 'Computer Networks Class Notes' AND file_path = 'seed/notes/cse311-os.pdf';

UPDATE listings SET description = 'Half-size 400-point breadboard, 120 jumper wires and 50 assorted LEDs and resistors. Perfect for DLD lab.'
  WHERE id = 13 AND description LIKE 'Full-size 830-point breadboard%';
