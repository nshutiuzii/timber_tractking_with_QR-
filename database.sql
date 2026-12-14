USE `if0_43552829_timberproject`;

SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS `users`, `sale_items`, `sales`, `transport_items`, `transports`, `timber_history`, `timber`, `warehouses`, `forests`, `customers`, `settings`;
SET FOREIGN_KEY_CHECKS = 1;

-- 0. Users (Authentication)
CREATE TABLE `users` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `username` VARCHAR(50) UNIQUE NOT NULL,
  `full_name` VARCHAR(100) NOT NULL,
  `role` VARCHAR(50) NOT NULL DEFAULT 'Admin',
  `password_hash` VARCHAR(255) NOT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 1. Forests
CREATE TABLE `forests` (
  `id` VARCHAR(50) PRIMARY KEY,
  `name` VARCHAR(150) NOT NULL,
  `location` VARCHAR(150) NOT NULL,
  `area` DECIMAL(10,2) NOT NULL DEFAULT 0,
  `species` VARCHAR(150) NOT NULL,
  `manager` VARCHAR(100) NOT NULL,
  `status` VARCHAR(30) NOT NULL DEFAULT 'Active'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 2. Warehouses
CREATE TABLE `warehouses` (
  `id` VARCHAR(50) PRIMARY KEY,
  `name` VARCHAR(150) NOT NULL,
  `location` VARCHAR(150) NOT NULL,
  `capacity` INT NOT NULL DEFAULT 0,
  `manager` VARCHAR(100) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 3. Timber Registry
CREATE TABLE `timber` (
  `id` VARCHAR(50) PRIMARY KEY,
  `forest` VARCHAR(150) NOT NULL,
  `species` VARCHAR(100) NOT NULL,
  `category` VARCHAR(100) NOT NULL,
  `length` DECIMAL(10,3) NOT NULL DEFAULT 0,
  `width` DECIMAL(10,3) NOT NULL DEFAULT 0,
  `height` DECIMAL(10,3) NOT NULL DEFAULT 0,
  `diameter` DECIMAL(10,3) NOT NULL DEFAULT 0,
  `volume` DECIMAL(10,4) NOT NULL DEFAULT 0,
  `harvest_date` DATE NOT NULL,
  `status` VARCHAR(50) NOT NULL DEFAULT 'Harvested',
  `warehouse` VARCHAR(150) DEFAULT '',
  `notes` TEXT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 4. Timber Lifecycle History
CREATE TABLE `timber_history` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `timber_id` VARCHAR(50) NOT NULL,
  `title` VARCHAR(150) NOT NULL,
  `place` VARCHAR(150) NOT NULL,
  `event_date` DATE NOT NULL,
  `note` TEXT,
  FOREIGN KEY (`timber_id`) REFERENCES `timber`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 5. Transports / Shipments
CREATE TABLE `transports` (
  `id` VARCHAR(50) PRIMARY KEY,
  `driver` VARCHAR(100) NOT NULL,
  `vehicle` VARCHAR(50) NOT NULL,
  `origin` VARCHAR(150) NOT NULL,
  `destination` VARCHAR(150) NOT NULL,
  `departure` DATE NOT NULL,
  `arrival` DATE NULL,
  `status` VARCHAR(50) NOT NULL DEFAULT 'In Transit'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 6. Transport Junction Table
CREATE TABLE `transport_items` (
  `transport_id` VARCHAR(50) NOT NULL,
  `timber_id` VARCHAR(50) NOT NULL,
  PRIMARY KEY (`transport_id`, `timber_id`),
  FOREIGN KEY (`transport_id`) REFERENCES `transports`(`id`) ON DELETE CASCADE,
  FOREIGN KEY (`timber_id`) REFERENCES `timber`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 7. Customers
CREATE TABLE `customers` (
  `id` VARCHAR(50) PRIMARY KEY,
  `name` VARCHAR(150) NOT NULL,
  `phone` VARCHAR(50) NOT NULL,
  `email` VARCHAR(150) DEFAULT '',
  `address` VARCHAR(255) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 8. Sales
CREATE TABLE `sales` (
  `id` VARCHAR(50) PRIMARY KEY,
  `customer` VARCHAR(150) NOT NULL,
  `sale_date` DATE NOT NULL,
  `total` DECIMAL(12,2) NOT NULL DEFAULT 0,
  `payment` VARCHAR(50) NOT NULL DEFAULT 'Paid'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 9. Sale Items Junction Table
CREATE TABLE `sale_items` (
  `sale_id` VARCHAR(50) NOT NULL,
  `timber_id` VARCHAR(50) NOT NULL,
  PRIMARY KEY (`sale_id`, `timber_id`),
  FOREIGN KEY (`sale_id`) REFERENCES `sales`(`id`) ON DELETE CASCADE,
  FOREIGN KEY (`timber_id`) REFERENCES `timber`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 10. Settings
CREATE TABLE `settings` (
  `id` INT PRIMARY KEY,
  `company` VARCHAR(150) NOT NULL DEFAULT 'TimberTrack',
  `currency` VARCHAR(10) NOT NULL DEFAULT 'RWF'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ==========================================
-- SEED INITIAL DATA
-- Default Login: admin / admin123
-- ==========================================
INSERT INTO `users` (`username`, `full_name`, `role`, `password_hash`) VALUES
('admin', 'Administrator', 'System Admin', '$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi');

INSERT INTO `settings` (`id`, `company`, `currency`) VALUES (1, 'TimberTrack', 'RWF');

INSERT INTO `forests` (`id`, `name`, `location`, `area`, `species`, `manager`, `status`) VALUES
('FOR-001', 'Nyungwe Forest Zone', 'Nyamagabe, Rwanda', 1200, 'Eucalyptus, Pine', 'Jean Claude', 'Active'),
('FOR-002', 'Gishwati Plantation', 'Rutsiro, Rwanda', 680, 'Pine', 'Eric N.', 'Active');

INSERT INTO `warehouses` (`id`, `name`, `location`, `capacity`, `manager`) VALUES
('WH-001', 'Kigali Main Warehouse', 'Kigali, Rwanda', 500, 'Patrick M.'),
('WH-002', 'Musanze Warehouse', 'Musanze, Rwanda', 300, 'Alice U.');

INSERT INTO `timber` (`id`, `forest`, `species`, `category`, `length`, `width`, `height`, `diameter`, `volume`, `harvest_date`, `status`, `warehouse`, `notes`) VALUES
('TIM-2026-00001', 'Nyungwe Forest Zone', 'Eucalyptus', 'Round log', 4.000, 0.350, 0.350, 0.350, 0.3848, '2026-11-18', 'In Stock', 'Kigali Main Warehouse', 'Grade A'),
('TIM-2026-00002', 'Nyungwe Forest Zone', 'Pine', 'Round log', 3.500, 0.300, 0.300, 0.300, 0.2474, '2026-11-19', 'In Transit', '', 'Shipment TRN-001'),
('TIM-2026-00003', 'Gishwati Plantation', 'Pine', 'Processed plank', 3.000, 0.200, 0.050, 0.000, 0.0300, '2026-11-15', 'Sold', '', 'Sold to customer'),
('TIM-2026-00004', 'Gishwati Plantation', 'Eucalyptus', 'Round log', 5.000, 0.400, 0.400, 0.400, 0.6283, '2026-11-20', 'In Stock', 'Musanze Warehouse', '');

INSERT INTO `timber_history` (`timber_id`, `title`, `place`, `event_date`, `note`) VALUES
('TIM-2026-00001', 'Harvested', 'Nyungwe Forest Zone', '2026-11-18', 'Timber registered and harvested.'),
('TIM-2026-00001', 'Received into stock', 'Kigali Main Warehouse', '2026-11-19', 'Verified at warehouse reception.'),
('TIM-2026-00002', 'Harvested', 'Nyungwe Forest Zone', '2026-11-19', 'Timber registered.'),
('TIM-2026-00002', 'Dispatched', 'Nyungwe Forest Zone', '2026-11-20', 'Loaded onto vehicle RAB 123A.'),
('TIM-2026-00003', 'Harvested', 'Gishwati Plantation', '2026-11-15', 'Registered.'),
('TIM-2026-00003', 'Received into stock', 'Kigali Main Warehouse', '2026-11-16', 'Received.'),
('TIM-2026-00003', 'Sold', 'Kigali', '2026-11-21', 'Sale completed.'),
('TIM-2026-00004', 'Harvested', 'Gishwati Plantation', '2026-11-20', 'Registered.'),
('TIM-2026-00004', 'Received into stock', 'Musanze Warehouse', '2026-11-22', 'Received and checked.');

INSERT INTO `transports` (`id`, `driver`, `vehicle`, `origin`, `destination`, `departure`, `arrival`, `status`) VALUES
('TRN-001', 'Peter N.', 'RAB 123A', 'Nyungwe Forest Zone', 'Kigali Main Warehouse', '2026-11-20', '2026-11-22', 'In Transit');

INSERT INTO `transport_items` (`transport_id`, `timber_id`) VALUES
('TRN-001', 'TIM-2026-00002');

INSERT INTO `customers` (`id`, `name`, `phone`, `email`, `address`) VALUES
('CUS-001', 'GreenBuild Ltd', '+250 788 000 111', 'procurement@greenbuild.rw', 'Kigali, Rwanda');

INSERT INTO `sales` (`id`, `customer`, `sale_date`, `total`, `payment`) VALUES
('SAL-001', 'GreenBuild Ltd', '2026-11-21', 185000.00, 'Paid');

INSERT INTO `sale_items` (`sale_id`, `timber_id`) VALUES
('SAL-001', 'TIM-2026-00003');
