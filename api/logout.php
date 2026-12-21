<?php
declare(strict_types=1);
require __DIR__ . '/_bootstrap.php';

ft_require_method('POST');

try {
    ft_start_session();
    ft_require_csrf();
    $_SESSION = [];
    if (ini_get('session.use_cookies')) {
        $p = session_get_cookie_params();
        setcookie(session_name(), '', time() - 42000, $p['path'], $p['domain'], $p['secure'], $p['httponly']);
    }
    session_destroy();
    ft_json(['ok' => true, 'node' => ft_node()]);
} catch (Throwable $e) {
    error_log('logout.php error: ' . $e->getMessage());
    ft_json(['error' => '登出失敗', 'node' => ft_node()], 500);
}