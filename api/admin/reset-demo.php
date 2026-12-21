<?php
declare(strict_types=1);
require dirname(__DIR__) . '/_bootstrap.php';

ft_require_method('POST');

try {
    ft_start_session();
    ft_require_admin();
    ft_require_csrf();
    session_write_close();

    $body = ft_read_json();
    $clearOrders = !empty($body['clear_orders']);

    $pdo = ft_pdo();
    $pdo->beginTransaction();

    $demoIds = $pdo->query('SELECT id FROM events WHERE is_demo = 1')->fetchAll(PDO::FETCH_COLUMN);
    if ($demoIds) {
        $in = implode(',', array_fill(0, count($demoIds), '?'));
        if ($clearOrders) {
            $del = $pdo->prepare("DELETE FROM orders WHERE event_id IN ({$in})");
            $del->execute($demoIds);
        }
        $rst = $pdo->prepare("UPDATE events SET stock = 4 WHERE id IN ({$in})");
        $rst->execute($demoIds);
    }

    $pdo->commit();
    ft_json(['ok' => true, 'reset_count' => count($demoIds), 'node' => ft_node()]);
} catch (Throwable $e) {
    if (isset($pdo) && $pdo instanceof PDO && $pdo->inTransaction()) {
        $pdo->rollBack();
    }
    error_log('reset-demo.php error: ' . $e->getMessage());
    ft_json(['error' => '重設失敗', 'node' => ft_node()], 500);
}