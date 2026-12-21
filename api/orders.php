<?php
declare(strict_types=1);
require __DIR__ . '/_bootstrap.php';

$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');

try {
    ft_start_session();
    $user = ft_require_auth();

    if ($method === 'GET') {
        session_write_close();
        $stmt = ft_pdo()->prepare(
            'SELECT o.id, o.order_no, o.event_id, o.qty, o.unit_price, o.total_amount, o.status, o.created_at,
                    e.code AS event_code, e.title, e.event_time, e.venue, e.poster_key
               FROM orders o
               JOIN events e ON e.id = o.event_id
              WHERE o.user_id = :uid
              ORDER BY o.id DESC'
        );
        $stmt->execute([':uid' => $user['id']]);
        $rows = $stmt->fetchAll();

        $orders = array_map(static function (array $r): array {
            return [
                'id'           => (int)$r['id'],
                'order_no'     => (string)$r['order_no'],
                'event_id'     => (int)$r['event_id'],
                'event_code'   => (string)$r['event_code'],
                'title'        => (string)$r['title'],
                'event_time'   => (string)$r['event_time'],
                'venue'        => (string)$r['venue'],
                'poster_url'   => ft_presign_poster($r['poster_key'] ?: null),
                'qty'          => (int)$r['qty'],
                'unit_price'   => (int)$r['unit_price'],
                'total_amount' => (int)$r['total_amount'],
                'status'       => (string)$r['status'],
                'created_at'   => (string)$r['created_at'],
            ];
        }, $rows);

        ft_json(['orders' => $orders, 'node' => ft_node()]);
    }

    if ($method === 'POST') {
        ft_require_csrf();
        session_write_close();

        $body = ft_read_json();
        $eventId = (int)($body['event_id'] ?? 0);
        $qty = (int)($body['qty'] ?? 1);

        if ($eventId <= 0 || $qty < 1 || $qty > 4) {
            ft_json(['error' => '無效的場次或購買張數（1～4 張）', 'node' => ft_node()], 400);
        }

        $pdo = ft_pdo();
        $pdo->beginTransaction();

        // 第 1 步：原子條件更新，由 InnoDB 列鎖保證高併發不超賣
        $upd = $pdo->prepare(
            'UPDATE events
                SET stock = stock - :qty
              WHERE id = :eid
                AND is_active = 1
                AND stock >= :qty_chk'
        );
        $upd->execute([
            ':qty'     => $qty,
            ':eid'     => $eventId,
            ':qty_chk' => $qty,
        ]);

        if ($upd->rowCount() !== 1) {
            $chk = $pdo->prepare('SELECT stock, is_active FROM events WHERE id = :eid LIMIT 1');
            $chk->execute([':eid' => $eventId]);
            $row = $chk->fetch();
            $pdo->rollBack();

            if (!$row || (int)$row['is_active'] !== 1) {
                ft_json(['error' => '找不到該活動場次', 'node' => ft_node()], 404);
            }
            $rem = (int)$row['stock'];
            $msg = $rem === 0 ? '手慢了！該場次已售完（庫存 0）' : "庫存不足，目前僅剩 {$rem} 張";
            ft_json(['error' => $msg, 'remaining_stock' => $rem, 'node' => ft_node()], 409);
        }

        // 第 2 步：在鎖定 events 列狀態下讀取價格與檢查單人限購（加 FOR UPDATE 防快照舊讀）
        $evtStmt = $pdo->prepare(
            'SELECT title, event_time, venue, price, stock, max_per_user
               FROM events WHERE id = :eid LIMIT 1'
        );
        $evtStmt->execute([':eid' => $eventId]);
        $evt = $evtStmt->fetch();

        $sumStmt = $pdo->prepare(
            "SELECT COALESCE(SUM(qty), 0) AS bought
               FROM orders
              WHERE user_id = :uid AND event_id = :eid AND status = 'CONFIRMED'
                FOR UPDATE"
        );
        $sumStmt->execute([':uid' => $user['id'], ':eid' => $eventId]);
        $bought = (int)$sumStmt->fetchColumn();

        if ($bought + $qty > (int)$evt['max_per_user']) {
            $pdo->rollBack();
            ft_json([
                'error' => "本場次每位會員最多限購 {$evt['max_per_user']} 張（您已購買 {$bought} 張）",
                'node'  => ft_node(),
            ], 409);
        }

        // 第 3 步：建立訂單
        $orderNo = 'FT' . gmdate('ymd') . strtoupper(bin2hex(random_bytes(4)));
        $unitPrice = (int)$evt['price'];
        $totalAmount = $unitPrice * $qty;

        $ins = $pdo->prepare(
            "INSERT INTO orders (order_no, user_id, event_id, qty, unit_price, total_amount, status)
             VALUES (:ono, :uid, :eid, :qty, :up, :tot, 'CONFIRMED')"
        );
        $ins->execute([
            ':ono' => $orderNo,
            ':uid' => $user['id'],
            ':eid' => $eventId,
            ':qty' => $qty,
            ':up'  => $unitPrice,
            ':tot' => $totalAmount,
        ]);

        $orderId = (int)$pdo->lastInsertId();
        $pdo->commit();

        ft_json([
            'order' => [
                'id'           => $orderId,
                'order_no'     => $orderNo,
                'event_id'     => $eventId,
                'title'        => (string)$evt['title'],
                'event_time'   => (string)$evt['event_time'],
                'venue'        => (string)$evt['venue'],
                'qty'          => $qty,
                'total_amount' => $totalAmount,
                'status'       => 'CONFIRMED',
            ],
            'remaining_stock' => (int)$evt['stock'],
            'node'            => ft_node(),
        ], 201);
    }

    ft_json(['error' => 'Method Not Allowed', 'node' => ft_node()], 405);
} catch (Throwable $e) {
    if (isset($pdo) && $pdo instanceof PDO && $pdo->inTransaction()) {
        $pdo->rollBack();
    }
    error_log('orders.php error: ' . $e->getMessage());
    ft_json(['error' => '交易處理失敗，請稍後重試', 'node' => ft_node()], 500);
}