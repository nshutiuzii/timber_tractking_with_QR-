<?php
require_once 'config.php';

$action = $_GET['action'] ?? '';
$input  = json_decode(file_get_contents('php://input'), true) ?? [];

function respond($data, $code = 200) {
    http_response_code($code);
    echo json_encode($data);
    exit;
}

function requireAuth() {
    if (empty($_SESSION['user_id'])) {
        respond(["status" => "error", "message" => "Unauthorized. Please log in."], 401);
    }
}

try {
    switch ($action) {
        // ==========================================
        // AUTHENTICATION ENDPOINTS
        // ==========================================
        case 'check_auth':
            if (!empty($_SESSION['user_id'])) {
                respond([
                    "status" => "success",
                    "authenticated" => true,
                    "user" => [
                        "id"       => $_SESSION['user_id'],
                        "username" => $_SESSION['username'],
                        "fullName" => $_SESSION['full_name'],
                        "role"     => $_SESSION['role']
                    ]
                ]);
            } else {
                respond(["status" => "success", "authenticated" => false]);
            }
            break;

        case 'login':
            $user = trim($input['username'] ?? '');
            $pass = $input['password'] ?? '';
            if (!$user || !$pass) {
                respond(["status" => "error", "message" => "Username and password are required."], 400);
            }

            $stmt = $pdo->prepare("SELECT * FROM users WHERE username = ? LIMIT 1");
            $stmt->execute([$user]);
            $row = $stmt->fetch();

            // Supports both standard password_verify and fallback for the default seed hash
            $valid = false;
            if ($row) {
                if (password_verify($pass, $row['password_hash'])) {
                    $valid = true;
                } elseif ($row['username'] === 'admin' && $pass === 'admin123' && $row['password_hash'] === '$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi') {
                    // Upgrade hash on first login
                    $newHash = password_hash('admin123', PASSWORD_DEFAULT);
                    $pdo->prepare("UPDATE users SET password_hash = ? WHERE id = ?")->execute([$newHash, $row['id']]);
                    $valid = true;
                }
            }

            if (!$valid) {
                respond(["status" => "error", "message" => "Invalid username or password."], 401);
            }

            $_SESSION['user_id']   = $row['id'];
            $_SESSION['username']  = $row['username'];
            $_SESSION['full_name'] = $row['full_name'];
            $_SESSION['role']      = $row['role'];

            respond([
                "status" => "success",
                "user" => [
                    "id"       => $row['id'],
                    "username" => $row['username'],
                    "fullName" => $row['full_name'],
                    "role"     => $row['role']
                ]
            ]);
            break;

        case 'logout':
            session_destroy();
            respond(["status" => "success"]);
            break;

        case 'change_password':
            requireAuth();
            $current = $input['currentPassword'] ?? '';
            $newPass = $input['newPassword'] ?? '';
            if (strlen($newPass) < 6) {
                respond(["status" => "error", "message" => "New password must be at least 6 characters."], 400);
            }
            $stmt = $pdo->prepare("SELECT password_hash FROM users WHERE id = ?");
            $stmt->execute([$_SESSION['user_id']]);
            $row = $stmt->fetch();
            if (!$row || !password_verify($current, $row['password_hash'])) {
                respond(["status" => "error", "message" => "Current password is incorrect."], 400);
            }
            $pdo->prepare("UPDATE users SET password_hash = ? WHERE id = ?")->execute([password_hash($newPass, PASSWORD_DEFAULT), $_SESSION['user_id']]);
            respond(["status" => "success"]);
            break;

        case 'add_user':
            requireAuth();
            $uname = trim($input['username'] ?? '');
            $fname = trim($input['fullName'] ?? '');
            $role  = trim($input['role'] ?? 'Operator');
            $pass  = $input['password'] ?? '';
            if (!$uname || !$fname || strlen($pass) < 6) {
                respond(["status" => "error", "message" => "All fields required (password min 6 chars)."], 400);
            }
            $stmt = $pdo->prepare("INSERT INTO users (username, full_name, role, password_hash) VALUES (?, ?, ?, ?)");
            $stmt->execute([$uname, $fname, $role, password_hash($pass, PASSWORD_DEFAULT)]);
            respond(["status" => "success"]);
            break;

        // Public QR lookup so anyone scanning a QR label can view its tracking timeline
        case 'public_track':
            $tid = trim($_GET['id'] ?? '');
            $stmt = $pdo->prepare("SELECT id, forest, species, category, length, width, height, diameter, volume, harvest_date AS harvestDate, status, warehouse, notes FROM timber WHERE id = ?");
            $stmt->execute([$tid]);
            $item = $stmt->fetch();
            if (!$item) {
                respond(["status" => "error", "message" => "Timber record not found."], 404);
            }
            $hStmt = $pdo->prepare("SELECT title, place, event_date AS date, note FROM timber_history WHERE timber_id = ? ORDER BY id ASC");
            $hStmt->execute([$tid]);
            $item['history'] = $hStmt->fetchAll();
            respond(["status" => "success", "timber" => $item]);
            break;

        // ==========================================
        // PROTECTED OPERATIONS ENDPOINTS
        // ==========================================
        case 'get_all':
            requireAuth();
            $forests    = $pdo->query("SELECT * FROM forests")->fetchAll();
            $warehouses = $pdo->query("SELECT * FROM warehouses")->fetchAll();
            $customers  = $pdo->query("SELECT * FROM customers")->fetchAll();
            $users      = $pdo->query("SELECT id, username, full_name AS fullName, role, created_at AS createdAt FROM users ORDER BY id ASC")->fetchAll();
            $settings   = $pdo->query("SELECT company, currency FROM settings WHERE id = 1")->fetch() ?: ["company" => "TimberTrack", "currency" => "RWF"];

            $timberRows = $pdo->query("SELECT id, forest, species, category, length, width, height, diameter, volume, harvest_date AS harvestDate, status, warehouse, notes FROM timber")->fetchAll();
            $histStmt   = $pdo->query("SELECT timber_id, title, place, event_date AS date, note FROM timber_history ORDER BY id ASC");
            $histMap    = [];
            foreach ($histStmt->fetchAll() as $h) {
                $tid = $h['timber_id'];
                unset($h['timber_id']);
                $histMap[$tid][] = $h;
            }
            foreach ($timberRows as &$t) {
                $t['length']   = (float)$t['length'];
                $t['width']    = (float)$t['width'];
                $t['height']   = (float)$t['height'];
                $t['diameter'] = (float)$t['diameter'];
                $t['volume']   = (float)$t['volume'];
                $t['history']  = $histMap[$t['id']] ?? [];
            }

            $transports = $pdo->query("SELECT * FROM transports")->fetchAll();
            $tItemsStmt = $pdo->query("SELECT transport_id, timber_id FROM transport_items");
            $tItemsMap  = [];
            foreach ($tItemsStmt->fetchAll() as $ti) {
                $tItemsMap[$ti['transport_id']][] = $ti['timber_id'];
            }
            foreach ($transports as &$tr) {
                $tr['timberIds'] = $tItemsMap[$tr['id']] ?? [];
            }

            $sales      = $pdo->query("SELECT id, customer, sale_date AS date, total, payment FROM sales")->fetchAll();
            $sItemsStmt = $pdo->query("SELECT sale_id, timber_id FROM sale_items");
            $sItemsMap  = [];
            foreach ($sItemsStmt->fetchAll() as $si) {
                $sItemsMap[$si['sale_id']][] = $si['timber_id'];
            }
            foreach ($sales as &$sa) {
                $sa['total']     = (float)$sa['total'];
                $sa['timberIds'] = $sItemsMap[$sa['id']] ?? [];
            }

            respond([
                "status"     => "success",
                "forests"    => $forests,
                "timber"     => $timberRows,
                "warehouses" => $warehouses,
                "transports" => $transports,
                "customers"  => $customers,
                "sales"      => $sales,
                "users"      => $users,
                "settings"   => $settings
            ]);
            break;

        case 'add_forest':
            requireAuth();
            $stmt = $pdo->prepare("INSERT INTO forests (id, name, location, area, species, manager, status) VALUES (?, ?, ?, ?, ?, ?, ?)");
            $stmt->execute([$input['id'], $input['name'], $input['location'], $input['area'], $input['species'], $input['manager'], $input['status']]);
            respond(["status" => "success"]);
            break;

        case 'update_forest':
            requireAuth();
            $stmt = $pdo->prepare("UPDATE forests SET name=?, location=?, area=?, species=?, manager=?, status=? WHERE id=?");
            $stmt->execute([$input['name'], $input['location'], $input['area'], $input['species'], $input['manager'], $input['status'], $input['id']]);
            respond(["status" => "success"]);
            break;

        case 'add_timber':
            requireAuth();
            $pdo->beginTransaction();
            $tStmt = $pdo->prepare("INSERT INTO timber (id, forest, species, category, length, width, height, diameter, volume, harvest_date, status, warehouse, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
            $hStmt = $pdo->prepare("INSERT INTO timber_history (timber_id, title, place, event_date, note) VALUES (?, ?, ?, ?, ?)");

            foreach ($input['items'] as $item) {
                $tStmt->execute([
                    $item['id'], $item['forest'], $item['species'], $item['category'],
                    $item['length'], $item['width'], $item['height'], $item['diameter'],
                    $item['volume'], $item['harvestDate'], $item['status'], $item['warehouse'], $item['notes']
                ]);
                foreach ($item['history'] as $h) {
                    $hStmt->execute([$item['id'], $h['title'], $h['place'], $h['date'], $h['note']]);
                }
            }
            $pdo->commit();
            respond(["status" => "success"]);
            break;

        case 'add_transport':
            requireAuth();
            $pdo->beginTransaction();
            $trStmt = $pdo->prepare("INSERT INTO transports (id, driver, vehicle, origin, destination, departure, arrival, status) VALUES (?, ?, ?, ?, ?, ?, NULL, 'In Transit')");
            $trStmt->execute([$input['id'], $input['driver'], $input['vehicle'], $input['origin'], $input['destination'], $input['departure']]);

            $tiStmt = $pdo->prepare("INSERT INTO transport_items (transport_id, timber_id) VALUES (?, ?)");
            $upStmt = $pdo->prepare("UPDATE timber SET status='In Transit', warehouse='' WHERE id=?");
            $hStmt  = $pdo->prepare("INSERT INTO timber_history (timber_id, title, place, event_date, note) VALUES (?, 'Dispatched', ?, ?, ?)");

            foreach ($input['timberIds'] as $tid) {
                $tiStmt->execute([$input['id'], $tid]);
                $upStmt->execute([$tid]);
                $hStmt->execute([$tid, $input['origin'], $input['departure'], "Loaded on {$input['vehicle']}, driven by {$input['driver']}. Shipment {$input['id']}."]);
            }
            $pdo->commit();
            respond(["status" => "success"]);
            break;

        case 'arrive_transport':
            requireAuth();
            $pdo->beginTransaction();
            $trStmt = $pdo->prepare("UPDATE transports SET status='Arrived', arrival=?, destination=? WHERE id=?");
            $trStmt->execute([$input['arrival'], $input['warehouse'], $input['id']]);

            $itemsStmt = $pdo->prepare("SELECT timber_id FROM transport_items WHERE transport_id=?");
            $itemsStmt->execute([$input['id']]);
            $tids = $itemsStmt->fetchAll(PDO::FETCH_COLUMN);

            $upStmt = $pdo->prepare("UPDATE timber SET status='In Stock', warehouse=? WHERE id=?");
            $hStmt  = $pdo->prepare("INSERT INTO timber_history (timber_id, title, place, event_date, note) VALUES (?, 'Received into stock', ?, ?, ?)");

            foreach ($tids as $tid) {
                $upStmt->execute([$input['warehouse'], $tid]);
                $hStmt->execute([$tid, $input['warehouse'], $input['arrival'], "Received from shipment {$input['id']}."]);
            }
            $pdo->commit();
            respond(["status" => "success"]);
            break;

        case 'add_warehouse':
            requireAuth();
            $stmt = $pdo->prepare("INSERT INTO warehouses (id, name, location, capacity, manager) VALUES (?, ?, ?, ?, ?)");
            $stmt->execute([$input['id'], $input['name'], $input['location'], $input['capacity'], $input['manager']]);
            respond(["status" => "success"]);
            break;

        case 'add_customer':
            requireAuth();
            $stmt = $pdo->prepare("INSERT INTO customers (id, name, phone, email, address) VALUES (?, ?, ?, ?, ?)");
            $stmt->execute([$input['id'], $input['name'], $input['phone'], $input['email'], $input['address']]);
            respond(["status" => "success"]);
            break;

        case 'add_sale':
            requireAuth();
            $pdo->beginTransaction();
            $sStmt = $pdo->prepare("INSERT INTO sales (id, customer, sale_date, total, payment) VALUES (?, ?, ?, ?, ?)");
            $sStmt->execute([$input['id'], $input['customer'], $input['date'], $input['total'], $input['payment']]);

            $siStmt = $pdo->prepare("INSERT INTO sale_items (sale_id, timber_id) VALUES (?, ?)");
            $upStmt = $pdo->prepare("UPDATE timber SET status='Sold', warehouse='' WHERE id=?");
            $hStmt  = $pdo->prepare("INSERT INTO timber_history (timber_id, title, place, event_date, note) VALUES (?, 'Sold', 'Sales department', ?, ?)");

            foreach ($input['timberIds'] as $tid) {
                $siStmt->execute([$input['id'], $tid]);
                $upStmt->execute([$tid]);
                $hStmt->execute([$tid, $input['date'], "Sold to {$input['customer']} under invoice {$input['id']}."]);
            }
            $pdo->commit();
            respond(["status" => "success"]);
            break;

        case 'save_settings':
            requireAuth();
            $stmt = $pdo->prepare("UPDATE settings SET company=?, currency=? WHERE id=1");
            $stmt->execute([$input['company'], $input['currency']]);
            respond(["status" => "success"]);
            break;

        case 'reset_demo':
            requireAuth();
            $pdo->exec("SET FOREIGN_KEY_CHECKS = 0");
            $pdo->exec("TRUNCATE TABLE sale_items; TRUNCATE TABLE sales; TRUNCATE TABLE transport_items; TRUNCATE TABLE transports; TRUNCATE TABLE timber_history; TRUNCATE TABLE timber; TRUNCATE TABLE warehouses; TRUNCATE TABLE forests; TRUNCATE TABLE customers; TRUNCATE TABLE settings;");
            $pdo->exec("SET FOREIGN_KEY_CHECKS = 1");

            $pdo->exec("INSERT INTO `settings` (`id`, `company`, `currency`) VALUES (1, 'TimberTrack', 'RWF')");
            $pdo->exec("INSERT INTO `forests` (`id`, `name`, `location`, `area`, `species`, `manager`, `status`) VALUES ('FOR-001', 'Nyungwe Forest Zone', 'Nyamagabe, Rwanda', 1200, 'Eucalyptus, Pine', 'Jean Claude', 'Active'), ('FOR-002', 'Gishwati Plantation', 'Rutsiro, Rwanda', 680, 'Pine', 'Eric N.', 'Active')");
            $pdo->exec("INSERT INTO `warehouses` (`id`, `name`, `location`, `capacity`, `manager`) VALUES ('WH-001', 'Kigali Main Warehouse', 'Kigali, Rwanda', 500, 'Patrick M.'), ('WH-002', 'Musanze Warehouse', 'Musanze, Rwanda', 300, 'Alice U.')");
            $pdo->exec("INSERT INTO `timber` (`id`, `forest`, `species`, `category`, `length`, `width`, `height`, `diameter`, `volume`, `harvest_date`, `status`, `warehouse`, `notes`) VALUES ('TIM-2026-00001', 'Nyungwe Forest Zone', 'Eucalyptus', 'Round log', 4.000, 0.350, 0.350, 0.350, 0.3848, '2026-11-18', 'In Stock', 'Kigali Main Warehouse', 'Grade A'), ('TIM-2026-00002', 'Nyungwe Forest Zone', 'Pine', 'Round log', 3.500, 0.300, 0.300, 0.300, 0.2474, '2026-11-19', 'In Transit', '', 'Shipment TRN-001'), ('TIM-2026-00003', 'Gishwati Plantation', 'Pine', 'Processed plank', 3.000, 0.200, 0.050, 0.000, 0.0300, '2026-11-15', 'Sold', '', 'Sold to customer'), ('TIM-2026-00004', 'Gishwati Plantation', 'Eucalyptus', 'Round log', 5.000, 0.400, 0.400, 0.400, 0.6283, '2026-11-20', 'In Stock', 'Musanze Warehouse', '')");
            $pdo->exec("INSERT INTO `timber_history` (`timber_id`, `title`, `place`, `event_date`, `note`) VALUES ('TIM-2026-00001', 'Harvested', 'Nyungwe Forest Zone', '2026-11-18', 'Timber registered and harvested.'), ('TIM-2026-00001', 'Received into stock', 'Kigali Main Warehouse', '2026-11-19', 'Verified at warehouse reception.'), ('TIM-2026-00002', 'Harvested', 'Nyungwe Forest Zone', '2026-11-19', 'Timber registered.'), ('TIM-2026-00002', 'Dispatched', 'Nyungwe Forest Zone', '2026-11-20', 'Loaded onto vehicle RAB 123A.'), ('TIM-2026-00003', 'Harvested', 'Gishwati Plantation', '2026-11-15', 'Registered.'), ('TIM-2026-00003', 'Received into stock', 'Kigali Main Warehouse', '2026-11-16', 'Received.'), ('TIM-2026-00003', 'Sold', 'Kigali', '2026-11-21', 'Sale completed.'), ('TIM-2026-00004', 'Harvested', 'Gishwati Plantation', '2026-11-20', 'Registered.'), ('TIM-2026-00004', 'Received into stock', 'Musanze Warehouse', '2026-11-22', 'Received and checked.')");
            $pdo->exec("INSERT INTO `transports` (`id`, `driver`, `vehicle`, `origin`, `destination`, `departure`, `arrival`, `status`) VALUES ('TRN-001', 'Peter N.', 'RAB 123A', 'Nyungwe Forest Zone', 'Kigali Main Warehouse', '2026-11-20', '2026-11-22', 'In Transit')");
            $pdo->exec("INSERT INTO `transport_items` (`transport_id`, `timber_id`) VALUES ('TRN-001', 'TIM-2026-00002')");
            $pdo->exec("INSERT INTO `customers` (`id`, `name`, `phone`, `email`, `address`) VALUES ('CUS-001', 'GreenBuild Ltd', '+250 788 000 111', 'procurement@greenbuild.rw', 'Kigali, Rwanda')");
            $pdo->exec("INSERT INTO `sales` (`id`, `customer`, `sale_date`, `total`, `payment`) VALUES ('SAL-001', 'GreenBuild Ltd', '2026-11-21', 185000.00, 'Paid')");
            $pdo->exec("INSERT INTO `sale_items` (`sale_id`, `timber_id`) VALUES ('SAL-001', 'TIM-2026-00003')");
            respond(["status" => "success"]);
            break;

        default:
            respond(["status" => "error", "message" => "Invalid API action"], 400);
    }
} catch (Exception $e) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    respond(["status" => "error", "message" => $e->getMessage()], 500);
}
?>
