CREATE DATABASE IF NOT EXISTS cit_find_db;
USE cit_find_db;

CREATE TABLE IF NOT EXISTS users (
  user_id INT AUTO_INCREMENT PRIMARY KEY,
  fullname VARCHAR(150) NOT NULL,
  email VARCHAR(150) NOT NULL UNIQUE,
  password VARCHAR(255) NULL,
  contact_number VARCHAR(50) NULL,
  user_type ENUM('user', 'admin') NOT NULL DEFAULT 'user',
  is_verified TINYINT(1) NOT NULL DEFAULT 1,
  last_login DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS items (
  item_id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NULL,
  item_name VARCHAR(200) NOT NULL,
  description TEXT NOT NULL,
  location VARCHAR(200) NOT NULL,
  category VARCHAR(100) NOT NULL DEFAULT 'Other',
  item_type ENUM('lost', 'found') NOT NULL DEFAULT 'found',
  image_path VARCHAR(500) NULL,
  contact_email VARCHAR(150) NULL,
  status ENUM('available', 'claimed') NOT NULL DEFAULT 'available',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_items_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE SET NULL
);

-- Speeds up the public listing (status filter + newest-first ordering).
-- Safe to run on an existing database; TiDB supports IF NOT EXISTS.
CREATE INDEX IF NOT EXISTS idx_items_status_created ON items (status, created_at);

CREATE TABLE IF NOT EXISTS claims (
  claim_id INT AUTO_INCREMENT PRIMARY KEY,
  item_id INT NOT NULL,
  claimant_id INT NULL,
  claimant_name VARCHAR(150) NOT NULL,
  claimant_email VARCHAR(150) NOT NULL,
  claimant_contact VARCHAR(100) NOT NULL,
  proof_image VARCHAR(500) NULL,
  notes TEXT NULL,
  status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
  admin_notes TEXT NULL,
  reviewed_by INT NULL,
  reviewed_at DATETIME NULL,
  claim_date TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_claims_item FOREIGN KEY (item_id) REFERENCES items(item_id) ON DELETE CASCADE,
  CONSTRAINT fk_claims_claimant FOREIGN KEY (claimant_id) REFERENCES users(user_id) ON DELETE SET NULL,
  CONSTRAINT fk_claims_reviewer FOREIGN KEY (reviewed_by) REFERENCES users(user_id) ON DELETE SET NULL
);
