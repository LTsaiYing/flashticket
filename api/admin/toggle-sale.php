<?php
declare(strict_types=1);
require __DIR__ . '/../_bootstrap.php';

if (strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    ft_json(['error' => 'Method Not Allowed', 'node' => ft_node()], 405);
}

try {
    ft_start_session();
    $user = ft_require_auth();
    if (($user['role'] ?? '') !== 'admin') {
        ft_json(['error' => '權限不足，僅限管理員操作', 'node' => ft_node()], 403);
    }
    ft_require_csrf();
    session_write_close();

    $body = ft_read_json();
    $eventId = (int)($body['event_id'] ?? 0);
    $saleOpen = !empty($body['sale_open']) ? 1 : 0;

    if ($eventId <= 0) {
        ft_json(['error' => '無效的活動場次', 'node' => ft_node()], 400);
    }

    $pdo = ft_pdo();
    $chk = $pdo->prepare('SELECT id FROM events WHERE id = :id LIMIT 1');
    $chk->execute([':id' => $eventId]);
    if (!$chk->fetch()) {
        ft_json(['error' => '找不到該活動場次', 'node' => ft_node()], 404);
    }

    $stmt = $pdo->prepare('UPDATE events SET sale_open = :open WHERE id = :id');
    $stmt->execute([':open' => $saleOpen, ':id' => $eventId]);

    ft_json([
        'ok'        => true,
        'event_id'  => $eventId,
        'sale_open' => $saleOpen,
        'node'      => ft_node(),
    ]);
} catch (Throwable $e) {
    error_log('toggle-sale.php error: ' . $e->getMessage());
    ft_json(['error' => '更新搶票狀態失敗', 'node' => ft_node()], 500);
}