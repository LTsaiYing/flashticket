<?php
declare(strict_types=1);

// 禁止直接由瀏覽器存取此共用檔案
if (realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) {
    http_response_code(403);
    exit('Forbidden');
}

ini_set('display_errors', '0');
error_reporting(E_ALL);

function ft_read_ini(string $path): array
{
    if (!is_readable($path)) {
        return [];
    }
    $parsed = parse_ini_file($path, true, INI_SCANNER_NORMAL);
    if (!is_array($parsed)) {
        return [];
    }
    $flat = [];
    foreach ($parsed as $k => $v) {
        if (is_array($v)) {
            foreach ($v as $sk => $sv) {
                $flat[strtolower((string)$sk)] = $sv;
            }
        } else {
            $flat[strtolower((string)$k)] = $v;
        }
    }
    return $flat;
}

function ft_config(): array
{
    static $cfg = null;
    if ($cfg !== null) {
        return $cfg;
    }

    $rds = ft_read_ini('/etc/lamp-rds.ini');
    $app = ft_read_ini('/etc/lamp-app.ini');
    $merged = array_merge($rds, $app);

    $cfg = [
        'db_host'       => (string)($merged['db_host'] ?? $merged['host'] ?? $merged['endpoint'] ?? $merged['rds_host'] ?? 'database-1.clyii808ca5o.us-east-1.rds.amazonaws.com'),
        'db_port'       => (int)($merged['db_port'] ?? $merged['port'] ?? 3306),
        'db_name'       => (string)($merged['db_name'] ?? $merged['dbname'] ?? $merged['database'] ?? $merged['db'] ?? 'lamp_lab'),
        'db_user'       => (string)($merged['db_user'] ?? $merged['user'] ?? $merged['username'] ?? 'lamp_app'),
        'db_pass'       => (string)($merged['db_pass'] ?? $merged['password'] ?? $merged['pass'] ?? ''),
        's3_bucket'     => (string)($app['s3_bucket'] ?? ''),
        's3_region'     => (string)($app['s3_region'] ?? 'us-east-1'),
        'presign_ttl'   => (string)($app['presign_ttl'] ?? '+15 minutes'),
        'session_ttl'   => (int)($app['session_ttl'] ?? 7200),
        'autoload_path' => (string)($app['autoload_path'] ?? '/var/www/html/vendor/autoload.php'),
    ];
    return $cfg;
}

function ft_node(): array
{
    $host = gethostname() ?: 'unknown';
    $ip = $_SERVER['SERVER_ADDR'] ?? '';
    if ($ip === '' || $ip === '::1') {
        $resolved = @gethostbyname($host);
        $ip = ($resolved && $resolved !== $host) ? $resolved : 'unknown';
    }
    return [
        'hostname'   => $host,
        'private_ip' => $ip,
        'time_utc'   => gmdate('Y-m-d\TH:i:s\Z'),
    ];
}

// 供任何伺服器端 HTML 輸出使用，防止 XSS
function ft_h(string $value): string
{
    return htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

function ft_json(array $payload, int $status = 200): never
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store, no-cache, must-revalidate');
    header('X-Content-Type-Options: nosniff');
    header('X-Frame-Options: DENY');
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function ft_require_method(string $method): void
{
    if (strtoupper($_SERVER['REQUEST_METHOD'] ?? '') !== strtoupper($method)) {
        ft_json(['error' => 'Method Not Allowed', 'node' => ft_node()], 405);
    }
}

function ft_read_json(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        return [];
    }
    $data = json_decode($raw, true);
    if (!is_array($data)) {
        ft_json(['error' => '無效的 JSON 格式', 'node' => ft_node()], 400);
    }
    return $data;
}

function ft_pdo(): PDO
{
    static $pdo = null;
    if ($pdo !== null) {
        return $pdo;
    }
    $cfg = ft_config();
    $dsn = sprintf(
        'mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4',
        $cfg['db_host'],
        $cfg['db_port'],
        $cfg['db_name']
    );
    $pdo = new PDO($dsn, $cfg['db_user'], $cfg['db_pass'], [
        PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES   => false,
        PDO::ATTR_TIMEOUT            => 3,
    ]);
    return $pdo;
}

final class PdoSessionHandler implements SessionHandlerInterface
{
    public function __construct(private PDO $pdo, private int $ttl) {}

    public function open(string $path, string $name): bool { return true; }
    public function close(): bool { return true; }

    public function read(string $id): string|false
    {
        $stmt = $this->pdo->prepare(
            'SELECT data FROM user_sessions WHERE session_id = :id AND expires_at > UTC_TIMESTAMP() LIMIT 1'
        );
        $stmt->execute([':id' => $id]);
        $row = $stmt->fetch();
        return $row ? (string)$row['data'] : '';
    }

    public function write(string $id, string $data): bool
    {
        $userId = isset($_SESSION['user_id']) ? (int)$_SESSION['user_id'] : null;
        $stmt = $this->pdo->prepare(
            'INSERT INTO user_sessions (session_id, user_id, data, updated_at, expires_at)
             VALUES (:id, :uid, :data, UTC_TIMESTAMP(), DATE_ADD(UTC_TIMESTAMP(), INTERVAL :ttl SECOND))
             ON DUPLICATE KEY UPDATE
               user_id = VALUES(user_id),
               data = VALUES(data),
               updated_at = UTC_TIMESTAMP(),
               expires_at = VALUES(expires_at)'
        );
        $stmt->bindValue(':id', $id, PDO::PARAM_STR);
        if ($userId === null) {
            $stmt->bindValue(':uid', null, PDO::PARAM_NULL);
        } else {
            $stmt->bindValue(':uid', $userId, PDO::PARAM_INT);
        }
        $stmt->bindValue(':data', $data, PDO::PARAM_STR);
        $stmt->bindValue(':ttl', $this->ttl, PDO::PARAM_INT);
        return $stmt->execute();
    }

    public function destroy(string $id): bool
    {
        $stmt = $this->pdo->prepare('DELETE FROM user_sessions WHERE session_id = :id');
        return $stmt->execute([':id' => $id]);
    }

    public function gc(int $max_lifetime): int|false
    {
        $stmt = $this->pdo->prepare('DELETE FROM user_sessions WHERE expires_at <= UTC_TIMESTAMP()');
        $stmt->execute();
        return $stmt->rowCount();
    }
}

function ft_start_session(): void
{
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }
    $cfg = ft_config();
    $handler = new PdoSessionHandler(ft_pdo(), $cfg['session_ttl']);
    session_set_save_handler($handler, true);

    ini_set('session.use_strict_mode', '1');
    ini_set('session.use_only_cookies', '1');
    ini_set('session.gc_maxlifetime', (string)$cfg['session_ttl']);
    session_name('FLASHTICKET_SESSID');

    $isHttps = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || (strtolower($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');

    // 目前 ALB 為 HTTP Port 80，自動設為 false；日後上 HTTPS (443) 會自動轉 true
    session_set_cookie_params([
        'lifetime' => $cfg['session_ttl'],
        'path'     => '/',
        'secure'   => $isHttps,
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    session_start();
}

function ft_ensure_csrf(): string
{
    if (empty($_SESSION['csrf_token']) || !is_string($_SESSION['csrf_token'])) {
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    }
    return $_SESSION['csrf_token'];
}

function ft_require_csrf(): void
{
    $sent = (string)($_SERVER['HTTP_X_CSRF_TOKEN'] ?? '');
    $expected = (string)($_SESSION['csrf_token'] ?? '');
    if ($expected === '' || !hash_equals($expected, $sent)) {
        ft_json(['error' => 'CSRF 驗證失敗，請重新整理頁面後再試', 'node' => ft_node()], 403);
    }
}

function ft_current_user(): ?array
{
    if (empty($_SESSION['user_id'])) {
        return null;
    }
    $stmt = ft_pdo()->prepare('SELECT id, name, email, role FROM users WHERE id = :id LIMIT 1');
    $stmt->execute([':id' => (int)$_SESSION['user_id']]);
    $user = $stmt->fetch();
    if (!$user) {
        unset($_SESSION['user_id']);
        return null;
    }
    $user['id'] = (int)$user['id'];
    return $user;
}

function ft_require_auth(): array
{
    $user = ft_current_user();
    if (!$user) {
        ft_json(['error' => '請先登入會員', 'node' => ft_node()], 401);
    }
    return $user;
}

function ft_require_admin(): array
{
    $user = ft_require_auth();
    if ($user['role'] !== 'admin') {
        ft_json(['error' => '權限不足，僅限管理員操作', 'node' => ft_node()], 403);
    }
    return $user;
}

function ft_s3_client(): ?object
{
    static $client = null;
    static $attempted = false;
    if ($attempted) {
        return $client;
    }
    $attempted = true;

    $cfg = ft_config();
    if ($cfg['s3_bucket'] === '' || !is_readable($cfg['autoload_path'])) {
        return null;
    }
    require_once $cfg['autoload_path'];
    if (!class_exists('Aws\\S3\\S3Client')) {
        return null;
    }
    // 不寫死 Access Key，直接透過 EC2 綁定的 LabRole（IMDSv2）取得暫時憑證
    $client = new Aws\S3\S3Client([
        'version' => 'latest',
        'region'  => $cfg['s3_region'],
    ]);
    return $client;
}

function ft_presign_poster(?string $key): ?string
{
    if (!$key) {
        return null;
    }
    try {
        $s3 = ft_s3_client();
        if (!$s3) {
            return null;
        }
        $cfg = ft_config();
        $cmd = $s3->getCommand('GetObject', [
            'Bucket' => $cfg['s3_bucket'],
            'Key'    => $key,
        ]);
        $req = $s3->createPresignedRequest($cmd, $cfg['presign_ttl']);
        return (string)$req->getUri();
    } catch (Throwable $e) {
        error_log('S3 presign failed: ' . $e->getMessage());
        return null;
    }
}