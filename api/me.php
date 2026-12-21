<?php
declare(strict_types=1);
require __DIR__ . '/_bootstrap.php';

ft_require_method('GET');

try {
    ft_start_session();
    $csrf = ft_ensure_csrf();
    $user = ft_current_user();
    session_write_close();

    ft_json([
        'user'       => $user,
        'csrf_token' => $csrf,
        'node'       => ft_node(),
    ]);
} catch (Throwable $e) {
    error_log('me.php error: ' . $e->getMessage());
    ft_json(['error' => '無法讀取登入狀態', 'node' => ft_node()], 500);
}