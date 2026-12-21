<?php
declare(strict_types=1);
require dirname(__DIR__) . '/_bootstrap.php';

ft_require_method('POST');

try {
    ft_start_session();
    ft_require_admin();
    ft_require_csrf();
    session_write_close();

    // 若檔案超過 post_max_size，PHP 會清空 $_POST 與 $_FILES
    if (empty($_FILES) && empty($_POST) && (int)($_SERVER['CONTENT_LENGTH'] ?? 0) > 0) {
        ft_json(['error' => '檔案過大，超過伺服器上傳上限（5MB）', 'node' => ft_node()], 413);
    }

    $eventId = (int)($_POST['event_id'] ?? 0);
    if ($eventId <= 0) {
        ft_json(['error' => '請選擇活動場次', 'node' => ft_node()], 400);
    }
    if (!isset($_FILES['poster']) || !is_array($_FILES['poster'])) {
        ft_json(['error' => '未收到圖片檔案', 'node' => ft_node()], 400);
    }

    $file = $_FILES['poster'];
    if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
        ft_json(['error' => '圖片上傳失敗（錯誤碼：' . (int)$file['error'] . '）', 'node' => ft_node()], 400);
    }

    $maxBytes = 5 * 1024 * 1024;
    if ((int)$file['size'] <= 0 || (int)$file['size'] > $maxBytes) {
        ft_json(['error' => '圖片大小須介於 1 Byte～5MB', 'node' => ft_node()], 413);
    }

    $tmpPath = (string)$file['tmp_name'];
    $finfo = new finfo(FILEINFO_MIME_TYPE);
    $mime = $finfo->file($tmpPath);
    $allowed = [
        'image/jpeg' => 'jpg',
        'image/png'  => 'png',
        'image/webp' => 'webp',
    ];
    if (!isset($allowed[$mime]) || @getimagesize($tmpPath) === false) {
        ft_json(['error' => '僅允許有效的 JPG / PNG / WebP 圖片檔', 'node' => ft_node()], 400);
    }

    $pdo = ft_pdo();
    $evtStmt = $pdo->prepare('SELECT id, poster_key FROM events WHERE id = :id LIMIT 1');
    $evtStmt->execute([':id' => $eventId]);
    $evt = $evtStmt->fetch();
    if (!$evt) {
        ft_json(['error' => '找不到該活動場次', 'node' => ft_node()], 404);
    }

    $s3 = ft_s3_client();
    $cfg = ft_config();
    if (!$s3 || $cfg['s3_bucket'] === '') {
        ft_json(['error' => '尚未完成 S3 Bucket 或 AWS SDK 設定（/etc/lamp-app.ini）', 'node' => ft_node()], 500);
    }

    $newKey = sprintf('posters/evt-%d-%s.%s', $eventId, bin2hex(random_bytes(8)), $allowed[$mime]);
    $s3->putObject([
        'Bucket'       => $cfg['s3_bucket'],
        'Key'          => $newKey,
        'SourceFile'   => $tmpPath,
        'ContentType'  => $mime,
        'CacheControl' => 'private, max-age=900',
    ]);

    $upd = $pdo->prepare('UPDATE events SET poster_key = :key WHERE id = :id');
    $upd->execute([':key' => $newKey, ':id' => $eventId]);

    // 盡力清除舊海報，避免私有 Bucket 累積垃圾檔（失敗不影響上傳成功）
    if (!empty($evt['poster_key']) && $evt['poster_key'] !== $newKey) {
        try {
            $s3->deleteObject(['Bucket' => $cfg['s3_bucket'], 'Key' => $evt['poster_key']]);
        } catch (Throwable $ignore) {}
    }

    ft_json([
        'ok'         => true,
        'poster_key' => $newKey,
        'poster_url' => ft_presign_poster($newKey),
        'node'       => ft_node(),
    ]);
} catch (Throwable $e) {
    error_log('upload-poster.php error: ' . $e->getMessage());
    ft_json(['error' => 'S3 上傳失敗，請檢查 LabRole 與 Bucket 設定', 'node' => ft_node()], 500);
}