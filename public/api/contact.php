<?php
/**
 * Studiojeker — static-site contact endpoint for Metanet / Plesk (PHP).
 *
 * The marketing site is a Next.js static export. This script is the only
 * server-side runtime piece: validation, captcha check and mail via PHP mail().
 * No email is sent unless Cloudflare Turnstile confirmed the token.
 *
 * Deployed with the static files as /api/contact.php (from public/api/).
 */
declare(strict_types=1);

require_once __DIR__ . '/proxy-errors.php';
require_once __DIR__ . '/contact-guard.php';

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store');
header('Referrer-Policy: no-referrer');

/** Keep both lists in sync with lib/security/contact.ts. Minimums apply to filled fields. */
const FIELD_MINIMUMS = [
    'name' => 2,
    'company' => 2,
    'email' => 6,
    'phone' => 6,
    'message' => 10,
];

const FIELD_LIMITS = [
    'name' => 120,
    'company' => 160,
    'email' => 254,
    'phone' => 40,
    'message' => 4000,
];

function respond(int $status, array $payload): void
{
    // A submit before hydration (or without JavaScript) is a browser navigation.
    if (($_SERVER['REQUEST_METHOD'] ?? '') === 'POST'
        && str_contains($_SERVER['HTTP_ACCEPT'] ?? '', 'text/html')
        && !str_contains($_SERVER['CONTENT_TYPE'] ?? '', 'application/json')) {
        $english = ($_POST['locale'] ?? '') === 'en';
        $contactPath = $english ? '/en/contact/' : '/contact/';
        $landingPaths = ['/kmu-videos/', '/ai-content/'];
        $requestedPath = $_POST['returnPath'] ?? '';
        $returnPath = in_array($requestedPath, $landingPaths, true) ? $requestedPath : $contactPath;
        if ($status === 200 && $payload['ok'] === true) {
            header('Location: ' . $returnPath . '#contact-received', true, 303);
            exit;
        }

        http_response_code($status);
        header('Content-Type: text/html; charset=utf-8');
        $lang = $english ? 'en' : 'de';
        $title = $english ? 'Message could not be sent' : 'Die Nachricht konnte nicht gesendet werden';
        $hint = $english ? 'Go back in your browser to try again, or email us at'
            : 'Gehen Sie im Browser zurück, um es erneut zu versuchen, oder schreiben Sie uns an';
        echo '<!doctype html><html lang="' . $lang . '"><meta charset="utf-8">',
            '<meta name="viewport" content="width=device-width,initial-scale=1"><title>', $title,
            '</title><main><h1>', $title, '</h1><p>', $hint,
            ' <a href="mailto:mail@studiojeker.ch">mail@studiojeker.ch</a>.</p></main></html>';
        exit;
    }
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function as_string(mixed $value): string
{
    return is_string($value) ? $value : '';
}

/** Strip CR/LF and other controls to prevent header injection. */
function sanitize_header_safe(string $value): string
{
    return trim(preg_replace('/[\x00-\x1F\x7F]+/u', '', $value) ?? '');
}

function collapse_whitespace(string $value): string
{
    return trim(preg_replace('/\s+/u', ' ', $value) ?? '');
}

function field_length(string $value): int
{
    return function_exists('mb_strlen') ? mb_strlen($value, 'UTF-8') : strlen($value);
}

function length_ok(string $field, string $value): bool
{
    $length = field_length($value);
    return $length >= FIELD_MINIMUMS[$field] && $length <= FIELD_LIMITS[$field];
}

function is_valid_email(string $email): bool
{
    if ($email === '' || strlen($email) > FIELD_LIMITS['email']) {
        return false;
    }
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
        return false;
    }
    // Reject header-injection attempts that slipped past filter_var.
    return $email === sanitize_header_safe($email);
}

function client_ip(): string
{
    // Trust only REMOTE_ADDR (do not honour spoofable X-Forwarded-For here).
    $ip = $_SERVER['REMOTE_ADDR'] ?? '0.0.0.0';
    return is_string($ip) && $ip !== '' ? $ip : '0.0.0.0';
}

function load_config(): array
{
    // Safe defaults using the public Studiojeker inbox (no secrets).
    $config = [
        'to' => 'mail@studiojeker.ch',
        'from' => 'mail@studiojeker.ch',
        'from_name' => 'Studiojeker Website',
        'subject_prefix' => '[Website]',
        'rate_limit_max' => 8,
        'rate_limit_window_seconds' => 600,
    ];

    // contact.config.php is host-only; turnstile.config.php is written by the deployment.
    foreach (['contact.config.php', 'turnstile.config.php'] as $file) {
        $path = __DIR__ . '/' . $file;
        $overrides = is_readable($path) ? require $path : null;
        if (is_array($overrides)) {
            $config = array_merge($config, $overrides);
        }
    }

    return $config;
}

function rate_limit_ok(string $ip, int $max, int $windowSeconds): bool
{
    if ($max < 1 || $windowSeconds < 1) {
        return true;
    }

    $dir = sys_get_temp_dir() . '/studiojeker-contact-rate';
    if (!is_dir($dir) && !@mkdir($dir, 0700, true) && !is_dir($dir)) {
        // If we cannot store state, allow the request (fail open for UX).
        return true;
    }

    $file = $dir . '/' . hash('sha256', $ip) . '.json';
    $now = time();
    $hits = [];

    if (is_readable($file)) {
        $raw = file_get_contents($file);
        $decoded = is_string($raw) ? json_decode($raw, true) : null;
        if (is_array($decoded)) {
            foreach ($decoded as $ts) {
                if (is_int($ts) && ($now - $ts) < $windowSeconds) {
                    $hits[] = $ts;
                }
            }
        }
    }

    if (count($hits) >= $max) {
        return false;
    }

    $hits[] = $now;
    @file_put_contents($file, json_encode($hits), LOCK_EX);
    @chmod($file, 0600);

    return true;
}

function read_payload(): array
{
    $contentType = strtolower($_SERVER['CONTENT_TYPE'] ?? $_SERVER['HTTP_CONTENT_TYPE'] ?? '');

    if (strpos($contentType, 'application/json') !== false) {
        $raw = file_get_contents('php://input');
        if (!is_string($raw) || $raw === '') {
            return [];
        }
        $decoded = json_decode($raw, true);
        return is_array($decoded) ? $decoded : [];
    }

    // application/x-www-form-urlencoded or multipart
    return [
        'name' => $_POST['name'] ?? '',
        'company' => $_POST['company'] ?? '',
        'email' => $_POST['email'] ?? '',
        'phone' => $_POST['phone'] ?? '',
        'message' => $_POST['message'] ?? '',
        'website' => $_POST['website'] ?? '',
        'locale' => $_POST['locale'] ?? '',
        'source' => $_POST['source'] ?? '',
        'turnstileToken' => $_POST['cf-turnstile-response'] ?? '',
    ];
}

function encode_address_header(string $name, string $email): string
{
    $safeName = sanitize_header_safe($name);
    $safeEmail = sanitize_header_safe($email);
    if ($safeName === '') {
        return $safeEmail;
    }
    // RFC 2047-ish ASCII fallback — keep simple for Swiss hosting.
    $safeName = str_replace(['"', '\\'], '', $safeName);
    return sprintf('"%s" <%s>', $safeName, $safeEmail);
}

// --- Request gate ---

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    respond(405, ['ok' => false, 'error' => 'method_not_allowed']);
}

$config = load_config();
$to = sanitize_header_safe(as_string($config['to'] ?? ''));
$from = sanitize_header_safe(as_string($config['from'] ?? ''));
$fromName = sanitize_header_safe(as_string($config['from_name'] ?? 'Studiojeker Website'));
$subjectPrefix = sanitize_header_safe(as_string($config['subject_prefix'] ?? '[Website]'));
$rateMax = (int) ($config['rate_limit_max'] ?? 8);
$rateWindow = (int) ($config['rate_limit_window_seconds'] ?? 600);

if ($to === '' || !is_valid_email($to) || $from === '' || !is_valid_email($from)) {
    respond(503, ['ok' => false, 'error' => CONTACT_CLIENT_ERROR]);
}

$payload = read_payload();
$locale = ($payload['locale'] ?? '') === 'en' ? 'en' : 'de';
$logDir = as_string($config['log_dir'] ?? '');

/** Count the rejection anonymously, then answer without sending anything. */
$reject = static function (int $status, string $reason, string $error) use ($logDir, $locale): void {
    count_outcome($logDir, $reason, $locale);
    respond($status, ['ok' => false, 'error' => $error]);
};

if (!rate_limit_ok(client_ip(), $rateMax, $rateWindow)) {
    $reject(429, 'rate_limited', 'rate_limited');
}

// Give the same generic validation response as for any other invalid field.
$honeypot = as_string($payload['website'] ?? '');
if ($honeypot !== '') {
    $reject(400, 'honeypot', 'invalid');
}

$captchaToken = trim(as_string($payload['turnstileToken'] ?? ''));
if ($captchaToken === '') {
    $reject(403, 'captcha_missing', 'captcha');
}

$name = sanitize_header_safe(collapse_whitespace(as_string($payload['name'] ?? '')));
$company = sanitize_header_safe(collapse_whitespace(as_string($payload['company'] ?? '')));
$email = strtolower(sanitize_header_safe(collapse_whitespace(as_string($payload['email'] ?? ''))));
$phone = sanitize_header_safe(collapse_whitespace(as_string($payload['phone'] ?? '')));
// The message is body text. Preserve paragraphs and tabs when removing controls.
$message = str_replace(["\r\n", "\r"], "\n", as_string($payload['message'] ?? ''));
$message = trim(preg_replace('/[\x00-\x08\x0B-\x1F\x7F]/u', '', $message) ?? '');
// The offer pages put the selected package in front; it is not the visitor's own text.
$ownMessage = trim(preg_replace('/^Paket: [^\n]{1,200}\n\n/u', '', $message) ?? '');

if (
    !length_ok('name', $name) ||
    !length_ok('email', $email) ||
    !is_valid_email($email) ||
    !length_ok('message', $ownMessage) ||
    field_length($message) > FIELD_LIMITS['message'] ||
    ($company !== '' && !length_ok('company', $company)) ||
    ($phone !== '' && !length_ok('phone', $phone))
) {
    $reject(400, 'invalid_fields', 'invalid');
}

$spamScore = spam_score($name, $company, $ownMessage);
if ($spamScore >= 2) {
    $reject(400, 'random_text', 'invalid');
}

// Last gate before mail(): nothing below runs without a confirmed token.
$captcha = verify_captcha(
    $captchaToken,
    as_string($config['turnstile_secret'] ?? ''),
    array_values((array) ($config['turnstile_hostnames'] ?? [])),
    as_string($config['turnstile_verify_url'] ?? TURNSTILE_VERIFY_URL),
);
if ($captcha !== 'ok') {
    $reject($captcha === 'captcha_unavailable' ? 503 : 403, $captcha, 'captcha');
}

$subjectCore = $locale === 'en' ? 'Website enquiry' : 'Website-Anfrage';
$spamMark = $spamScore > 0 ? '[Spamverdacht] ' : '';
$subject = trim($spamMark . $subjectPrefix . ' ' . $subjectCore . ' — ' . $name);
$subject = sanitize_header_safe($subject);

$bodyLines = [
    'New enquiry from the Studiojeker website.',
    '',
    'Name: ' . $name,
    'Company: ' . ($company !== '' ? $company : '—'),
    'Email: ' . $email,
    'Phone: ' . ($phone !== '' ? $phone : '—'),
    'Locale: ' . $locale,
    '',
    'Message:',
    $message,
    '',
    '—',
    'Sent via /api/contact.php',
];
$body = implode("\n", $bodyLines);

$headers = [
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: 8bit',
    'From: ' . encode_address_header($fromName, $from),
    'Reply-To: ' . encode_address_header($name, $email),
    'X-Mailer: Studiojeker-Static-Contact',
    'X-Auto-Response-Suppress: All',
];

$additionalParams = '';
// Envelope sender (helps some shared hosts); only if from is safe.
if (is_valid_email($from)) {
    $additionalParams = '-f' . $from;
}

$sent = @mail($to, '=?UTF-8?B?' . base64_encode($subject) . '?=', $body, implode("\r\n", $headers), $additionalParams);

if (!$sent) {
    proxy_log('contact', 'mail() returned false');
    respond(502, ['ok' => false, 'error' => CONTACT_CLIENT_ERROR]);
}

count_outcome($logDir, $spamScore > 0 ? 'sent_marked' : 'sent', $locale);
respond(200, ['ok' => true]);
