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
            'SELECT o.id, o.order_no, o.event_id, o.seat_zone, o.teacher_name, o.qty, o.unit_price, o.total_amount, o.status, o.created_at,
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
                'seat_zone'    => (string)($r['seat_zone'] ?? ''),
                'teacher_name' => (string)($r['teacher_name'] ?? ''),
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
        $seatZone = trim((string)($body['seat_zone'] ?? ''));
        $teacherName = trim((string)($body['teacher_name'] ?? ''));

        if ($eventId <= 0 || $qty < 1 || $qty > 4) {
            ft_json(['error' => '無效的場次或購買張數（1～4 張）', 'node' => ft_node()], 400);
        }
        if ($seatZone === '' || mb_strlen($seatZone, 'UTF-8') > 60) {
            ft_json(['error' => '請選擇座位區域／時段（1～60 字）', 'node' => ft_node()], 400);
        }

        $eventVerifications = [
            'DEMO-UAT06' => [
                'answers'     => ['陳鈺方'],
                'empty_error' => '請輸入「產業科技實務」授課老師姓名（1～40 字）',
                'error'       => '驗證回答不正確，請重新輸入「產業科技實務」授課老師姓名',
            ],
            'CONCERT-2026' => [
                'answers'     => ['2'],
                'empty_error' => '請輸入驗證題答案（1+1=?）',
                'error'       => '答案不正確，請重新輸入 1+1 的結果',
            ],
            'CLOUD-SUMMIT' => [
                'answers'     => ['B505'],
                'empty_error' => '請輸入驗證題答案（現在上課的地點?）',
                'error'       => '答案不正確，請重新輸入現在上課的地點',
            ],
            'INDIE-NIGHT' => [
                'answers'     => ['許佳興'],
                'empty_error' => '請輸入驗證題答案（陳鈺方老師碩士指導教授是誰?）',
                'error'       => '答案不正確，請重新輸入陳鈺方老師碩士指導教授姓名',
            ],
            'COMEDY-2027' => [
                'answers'     => ['游象甫'],
                'empty_error' => '請輸入驗證題答案（現在系主任是誰?）',
                'error'       => '答案不正確，請重新輸入現在系主任姓名',
            ],
            'ART-EXPO-2027' => [
                'answers'     => ['梁若蘭'],
                'empty_error' => '請輸入驗證題答案（大學部助教叫甚麼名字?）',
                'error'       => '答案不正確，請重新輸入大學部助教姓名',
            ],
        ];

        $pdo = ft_pdo();

        // 在開啟交易與鎖庫存之前先查場次狀態與驗證答案
        $metaStmt = $pdo->prepare('SELECT code, is_demo, is_active, sale_open FROM events WHERE id = :eid LIMIT 1');
        $metaStmt->execute([':eid' => $eventId]);
        $evtMeta = $metaStmt->fetch();
        if (!$evtMeta || (int)$evtMeta['is_active'] !== 1) {
            ft_json(['error' => '找不到該活動場次', 'node' => ft_node()], 404);
        }
        if ((int)($evtMeta['sale_open'] ?? 1) !== 1) {
            ft_json(['error' => '此場次尚未開放搶票，請等待管理員開始搶票', 'node' => ft_node()], 409);
        }

        $eventCode = (string)$evtMeta['code'];
        if (array_key_exists($eventCode, $eventVerifications)) {
            $rule = $eventVerifications[$eventCode];
        } elseif ((int)$evtMeta['is_demo'] === 1) {
            $rule = $eventVerifications['DEMO-UAT06'];
        } else {
            $rule = null;
        }

        $storedAnswer = '';
        if ($rule !== null) {
            if ($teacherName === '' || mb_strlen($teacherName, 'UTF-8') > 40) {
                ft_json(['error' => $rule['empty_error'], 'node' => ft_node()], 400);
            }
            if (!empty($rule['answers'])) {
                $norm = static function (string $s): string {
                    $half = mb_convert_kana($s, 'as', 'UTF-8');
                    $clean = preg_replace('/\s+/u', '', $half) ?? $half;
                    return mb_strtolower($clean, 'UTF-8');
                };
                $allowedNorm = array_map($norm, $rule['answers']);
                if (!in_array($norm($teacherName), $allowedNorm, true)) {
                    ft_json(['error' => $rule['error'], 'node' => ft_node()], 400);
                }
            }
            $storedAnswer = $teacherName;
        }

        $pdo->beginTransaction();

        $upd = $pdo->prepare(
            'UPDATE events
                SET stock = stock - :qty
              WHERE id = :eid
                AND is_active = 1
                AND sale_open = 1
                AND stock >= :qty_chk'
        );
        $upd->execute([
            ':qty'     => $qty,
            ':eid'     => $eventId,
            ':qty_chk' => $qty,
        ]);

        if ($upd->rowCount() !== 1) {
            $chk = $pdo->prepare('SELECT stock, is_active, sale_open FROM events WHERE id = :eid LIMIT 1');
            $chk->execute([':eid' => $eventId]);
            $row = $chk->fetch();
            $pdo->rollBack();

            if (!$row || (int)$row['is_active'] !== 1) {
                ft_json(['error' => '找不到該活動場次', 'node' => ft_node()], 404);
            }
            if ((int)($row['sale_open'] ?? 1) !== 1) {
                ft_json(['error' => '此場次尚未開放搶票，請等待管理員開始搶票', 'node' => ft_node()], 409);
            }
            $rem = (int)$row['stock'];
            $msg = $rem === 0 ? '手慢了！該場次已售完（庫存 0）' : "庫存不足，目前僅剩 {$rem} 張";
            ft_json(['error' => $msg, 'remaining_stock' => $rem, 'node' => ft_node()], 409);
        }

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

        $orderNo = 'FT' . gmdate('ymd') . strtoupper(bin2hex(random_bytes(4)));
        $unitPrice = (int)$evt['price'];
        $totalAmount = $unitPrice * $qty;

        $ins = $pdo->prepare(
            "INSERT INTO orders (order_no, user_id, event_id, seat_zone, teacher_name, qty, unit_price, total_amount, status)
             VALUES (:ono, :uid, :eid, :zone, :teacher, :qty, :up, :tot, 'CONFIRMED')"
        );
        $ins->execute([
            ':ono'     => $orderNo,
            ':uid'     => $user['id'],
            ':eid'     => $eventId,
            ':zone'    => $seatZone,
            ':teacher' => $storedAnswer,
            ':qty'     => $qty,
            ':up'      => $unitPrice,
            ':tot'     => $totalAmount,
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
                'seat_zone'    => $seatZone,
                'teacher_name' => $storedAnswer,
                'qty'          => $qty,
                'total_amount' => $totalAmount,
                'status'       => 'CONFIRMED',
            ],
            'remaining_stock' => (int)$evt['stock'],
            'node'            => ft_node(),
        ], 201);
    }

    if ($method === 'PATCH') {
        ft_require_csrf();
        session_write_close();

        $body = ft_read_json();
        $orderId = (int)($body['order_id'] ?? 0);
        $seatZone = trim((string)($body['seat_zone'] ?? ''));
        $hasQty = array_key_exists('qty', $body) && $body['qty'] !== null && $body['qty'] !== '';
        $nextQty = $hasQty ? (int)$body['qty'] : null;

        if ($orderId <= 0) {
            ft_json(['error' => '無效的訂單編號', 'node' => ft_node()], 400);
        }
        if ($seatZone === '' || mb_strlen($seatZone, 'UTF-8') > 60) {
            ft_json(['error' => '請選擇座位區域／時段（1～60 字）', 'node' => ft_node()], 400);
        }
        if ($hasQty && ($nextQty < 1 || $nextQty > 4)) {
            ft_json(['error' => '購買張數須為 1～4 張', 'node' => ft_node()], 400);
        }

        $pdo = ft_pdo();
        $pdo->beginTransaction();

        $ordStmt = $pdo->prepare(
            'SELECT id, event_id, qty, unit_price, status
               FROM orders
              WHERE id = :oid AND user_id = :uid
              FOR UPDATE'
        );
        $ordStmt->execute([':oid' => $orderId, ':uid' => $user['id']]);
        $ord = $ordStmt->fetch();
        if (!$ord) {
            $pdo->rollBack();
            ft_json(['error' => '找不到該筆訂單', 'node' => ft_node()], 404);
        }
        if ((string)$ord['status'] !== 'CONFIRMED') {
            $pdo->rollBack();
            ft_json(['error' => '已取消的訂單無法修改', 'node' => ft_node()], 409);
        }

        $eventId = (int)$ord['event_id'];
        $oldQty = (int)$ord['qty'];
        $targetQty = $hasQty ? (int)$nextQty : $oldQty;
        $diff = $targetQty - $oldQty;

        $evtStmt = $pdo->prepare(
            'SELECT title, event_time, venue, stock, max_per_user
               FROM events
              WHERE id = :eid
              FOR UPDATE'
        );
        $evtStmt->execute([':eid' => $eventId]);
        $evt = $evtStmt->fetch();
        if (!$evt) {
            $pdo->rollBack();
            ft_json(['error' => '找不到該活動場次', 'node' => ft_node()], 404);
        }

        if ($diff > 0) {
            if ((int)$evt['stock'] < $diff) {
                $pdo->rollBack();
                $rem = (int)$evt['stock'];
                ft_json([
                    'error' => $rem === 0 ? '手慢了！該場次已售完，無法增加張數' : "庫存不足，目前僅剩 {$rem} 張可加購",
                    'node'  => ft_node(),
                ], 409);
            }
            $sumStmt = $pdo->prepare(
                "SELECT COALESCE(SUM(qty), 0)
                   FROM orders
                  WHERE user_id = :uid AND event_id = :eid AND id <> :oid AND status = 'CONFIRMED'
                    FOR UPDATE"
            );
            $sumStmt->execute([':uid' => $user['id'], ':eid' => $eventId, ':oid' => $orderId]);
            $otherQty = (int)$sumStmt->fetchColumn();
            if ($otherQty + $targetQty > (int)$evt['max_per_user']) {
                $pdo->rollBack();
                ft_json(['error' => "本場次每位會員最多限購 {$evt['max_per_user']} 張", 'node' => ft_node()], 409);
            }
            $updEvt = $pdo->prepare('UPDATE events SET stock = stock - :diff WHERE id = :eid');
            $updEvt->execute([':diff' => $diff, ':eid' => $eventId]);
        } elseif ($diff < 0) {
            $rel = abs($diff);
            $updEvt = $pdo->prepare('UPDATE events SET stock = stock + :rel WHERE id = :eid');
            $updEvt->execute([':rel' => $rel, ':eid' => $eventId]);
        }

        $unitPrice = (int)$ord['unit_price'];
        $totalAmount = $unitPrice * $targetQty;

        $updOrd = $pdo->prepare(
            'UPDATE orders
                SET seat_zone = :zone,
                    qty = :qty,
                    total_amount = :tot
              WHERE id = :oid AND user_id = :uid'
        );
        $updOrd->execute([
            ':zone' => $seatZone,
            ':qty'  => $targetQty,
            ':tot'  => $totalAmount,
            ':oid'  => $orderId,
            ':uid'  => $user['id'],
        ]);

        $remStmt = $pdo->prepare('SELECT stock FROM events WHERE id = :eid LIMIT 1');
        $remStmt->execute([':eid' => $eventId]);
        $remStock = (int)$remStmt->fetchColumn();

        $pdo->commit();

        ft_json([
            'ok' => true,
            'order' => [
                'id'           => $orderId,
                'event_id'     => $eventId,
                'seat_zone'    => $seatZone,
                'qty'          => $targetQty,
                'total_amount' => $totalAmount,
                'status'       => 'CONFIRMED',
            ],
            'remaining_stock' => $remStock,
            'node'            => ft_node(),
        ]);
    }

    if ($method === 'DELETE') {
        ft_require_csrf();
        session_write_close();

        $body = ft_read_json();
        $orderId = (int)($body['order_id'] ?? 0);
        if ($orderId <= 0) {
            ft_json(['error' => '無效的訂單編號', 'node' => ft_node()], 400);
        }

        $pdo = ft_pdo();
        $pdo->beginTransaction();

        $ordStmt = $pdo->prepare(
            'SELECT id, order_no, event_id, qty, status
               FROM orders
              WHERE id = :oid AND user_id = :uid
              FOR UPDATE'
        );
        $ordStmt->execute([':oid' => $orderId, ':uid' => $user['id']]);
        $ord = $ordStmt->fetch();
        if (!$ord) {
            $pdo->rollBack();
            ft_json(['error' => '找不到該筆訂單', 'node' => ft_node()], 404);
        }
        if ((string)$ord['status'] !== 'CONFIRMED') {
            $pdo->rollBack();
            ft_json(['error' => '此訂單已經取消過了', 'node' => ft_node()], 409);
        }

        $eventId = (int)$ord['event_id'];
        $qty = (int)$ord['qty'];

        $updOrd = $pdo->prepare(
            "UPDATE orders
                SET status = 'CANCELLED'
              WHERE id = :oid AND user_id = :uid"
        );
        $updOrd->execute([':oid' => $orderId, ':uid' => $user['id']]);

        $updEvt = $pdo->prepare('UPDATE events SET stock = stock + :qty WHERE id = :eid');
        $updEvt->execute([':qty' => $qty, ':eid' => $eventId]);

        $remStmt = $pdo->prepare('SELECT stock FROM events WHERE id = :eid LIMIT 1');
        $remStmt->execute([':eid' => $eventId]);
        $remStock = (int)$remStmt->fetchColumn();

        $pdo->commit();

        ft_json([
            'ok' => true,
            'order' => [
                'id'       => $orderId,
                'order_no' => (string)$ord['order_no'],
                'event_id' => $eventId,
                'status'   => 'CANCELLED',
            ],
            'released_qty'    => $qty,
            'remaining_stock' => $remStock,
            'node'            => ft_node(),
        ]);
    }

    ft_json(['error' => 'Method Not Allowed', 'node' => ft_node()], 405);
} catch (Throwable $e) {
    if (isset($pdo) && $pdo instanceof PDO && $pdo->inTransaction()) {
        $pdo->rollBack();
    }
    error_log('orders.php error: ' . $e->getMessage());
    ft_json(['error' => '交易處理失敗，請稍後重試', 'node' => ft_node()], 500);
}