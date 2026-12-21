<?php
declare(strict_types=1);
require __DIR__ . '/_bootstrap.php';

ft_require_method('POST');

try {
    ft_start_session();
    ft_require_csrf();
    $body = ft_read_json();

    $name = trim((string)($body['name'] ?? ''));
    $email = strtolower(trim((string)($body['email'] ?? '')));
    $password = (string)($body['password'] ?? '');

    if ($name === '' || mb_strlen($name, 'UTF-8') > 80) {
        ft_json(['error' => '請輸入 1～80 字的顯示名稱', 'node' => ft_node()], 400);
    }
    if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 120) {
        ft_json(['error' => '請輸入有效的電子郵件', 'node' => ft_node()], 400);
    }
    if (strlen($password) < 8) {
        ft_json(['error' => '密碼長度至少需 8 碼', 'node' => ft_node()], 400);
    }

    $pdo = ft_pdo();
    $chk = $pdo->prepare('SELECT id FROM users WHERE email = :email LIMIT 1');
    $chk->execute([':email' => $email]);
    if ($chk->fetch()) {
        ft_json(['error' => '此電子郵件已註冊過', 'node' => ft_node()], 409);
    }

    $hash = password_hash($password, PASSWORD_BCRYPT);
    $ins = $pdo->prepare(
        "INSERT INTO users (name, email, password_hash, role) VALUES (:name, :email, :hash, 'user')"
    );
    $ins->execute([
        ':name'  => $name,
        ':email' => $email,
        ':hash'  => $hash,
    ]);
    $userId = (int)$pdo->lastInsertId();

    session_regenerate_id(true);
    $_SESSION['user_id'] = $userId;
    $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    $csrf = $_SESSION['csrf_token'];
    session_write_close();

    ft_json([
        'user'       => ['id' => $userId, 'name' => $name, 'email' => $email, 'role' => 'user'],
        'csrf_token' => $csrf,
        'node'       => ft_node(),
    ], 201);
} catch (Throwable $e) {
    error_log('register.php error: ' . $e->getMessage());
    ft_json(['error' => '註冊失敗，請稍後再試', 'node' => ft_node()], 500);
}