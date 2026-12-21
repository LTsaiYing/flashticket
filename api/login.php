<?php
declare(strict_types=1);
require __DIR__ . '/_bootstrap.php';

ft_require_method('POST');

try {
    ft_start_session();
    ft_require_csrf();
    $body = ft_read_json();

    $email = strtolower(trim((string)($body['email'] ?? '')));
    $password = (string)($body['password'] ?? '');

    if ($email === '' || $password === '') {
        ft_json(['error' => '請輸入帳號與密碼', 'node' => ft_node()], 400);
    }

    $stmt = ft_pdo()->prepare(
        'SELECT id, name, email, password_hash, role FROM users WHERE email = :email LIMIT 1'
    );
    $stmt->execute([':email' => $email]);
    $user = $stmt->fetch();

    if (!$user || !password_verify($password, (string)$user['password_hash'])) {
        ft_json(['error' => '電子郵件或密碼錯誤', 'node' => ft_node()], 401);
    }

    session_regenerate_id(true);
    $_SESSION['user_id'] = (int)$user['id'];
    $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    $csrf = $_SESSION['csrf_token'];
    session_write_close();

    ft_json([
        'user' => [
            'id'    => (int)$user['id'],
            'name'  => (string)$user['name'],
            'email' => (string)$user['email'],
            'role'  => (string)$user['role'],
        ],
        'csrf_token' => $csrf,
        'node'       => ft_node(),
    ]);
} catch (Throwable $e) {
    error_log('login.php error: ' . $e->getMessage());
    ft_json(['error' => '登入失敗，請稍後再試', 'node' => ft_node()], 500);
}