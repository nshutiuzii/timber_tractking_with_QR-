<?php
header("Content-Type: application/json; charset=UTF-8");
session_start();

$host     = "localhost"; // <-- Replace with your InfinityFree MySQL Hostname
$dbname   = "if0_43552829_timberproject";
$username = "root";      // Default XAMPP MySQL user
$password = "";    // <-- Replace with your InfinityFree MySQL Password

try {
    $pdo = new PDO(
        "mysql:host=$host;dbname=$dbname;charset=utf8mb4",
        $username,
        $password,
        [
            PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES   => false
        ]
    );
} catch (PDOException $e) {
    http_response_code(500);
    echo json_encode(["status" => "error", "message" => "Database connection failed: " . $e->getMessage()]);
    exit;
}
?>
