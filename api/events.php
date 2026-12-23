<?php
declare(strict_types=1);
require __DIR__ . '/_bootstrap.php';

ft_require_method('GET');

try {
    // 公開瀏覽不開 Session，避免多人同時掃碼時搶占 Session 鎖
    $stmt = ft_pdo()->query(
        'SELECT id, code, title, event_time, venue, price, stock, max_per_user, is_demo, sale_open, poster_key
           FROM events
          WHERE is_active = 1
          ORDER BY is_demo DESC, id ASC'
    );
    $rows = $stmt->fetchAll();

    $events = array_map(static function (array $r): array {
        return [
            'id'           => (int)$r['id'],
            'code'         => (string)$r['code'],
            'title'        => (string)$r['title'],
            'event_time'   => (string)$r['event_time'],
            'venue'        => (string)$r['venue'],
            'price'        => (int)$r['price'],
            'stock'        => (int)$r['stock'],
            'max_per_user' => (int)$r['max_per_user'],
            'is_demo'      => (int)$r['is_demo'],
            'sale_open'    => (int)($r['sale_open'] ?? 1),
            'poster_url'   => ft_presign_poster($r['poster_key'] ?: null),
        ];
    }, $rows);

    ft_json(['events' => $events, 'node' => ft_node()]);
} catch (Throwable $e) {
    error_log('events.php error: ' . $e->getMessage());
    ft_json(['error' => '暫時無法讀取活動列表', 'node' => ft_node()], 500);
}