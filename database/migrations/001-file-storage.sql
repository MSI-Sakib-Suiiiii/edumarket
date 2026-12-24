-- Uploaded files kept in MySQL, so they survive restarts on hosts with a temporary disk.
CREATE TABLE IF NOT EXISTS files (
  path        VARCHAR(255) NOT NULL PRIMARY KEY,
  mime        VARCHAR(100) NOT NULL,
  size        INT UNSIGNED NOT NULL,
  data        LONGBLOB NOT NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;
