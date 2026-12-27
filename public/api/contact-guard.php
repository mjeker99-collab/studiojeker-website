<?php
declare(strict_types=1);

/**
 * Spam protection for /api/contact.php: captcha check, random-text signal and
 * anonymous counters. Blocked from direct HTTP access via api/.htaccess.
 */

const TURNSTILE_VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const TURNSTILE_TOKEN_MAX = 2048;
const CONTACT_LOG_RETENTION_DAYS = 180;

/**
 * Ask Cloudflare whether the token is genuine. Fails closed: anything other
 * than 'ok' must not lead to an email.
 *
 * @param list<string> $hostnames Allowed page hosts; an empty list skips the check.
 * @return 'ok'|'captcha_missing'|'captcha_invalid'|'captcha_unavailable'
 */
function verify_captcha(string $token, string $secret, array $hostnames, string $verifyUrl): string
{
    if ($token === '') {
        return 'captcha_missing';
    }
    if (strlen($token) > TURNSTILE_TOKEN_MAX) {
        return 'captcha_invalid';
    }
    if ($secret === '') {
        proxy_log('contact', 'Turnstile secret is not configured');
        return 'captcha_unavailable';
    }

    $ch = curl_init($verifyUrl);
    if ($ch === false) {
        return 'captcha_unavailable';
    }
    // The visitor's IP address is optional for Cloudflare and deliberately not sent.
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => http_build_query(['secret' => $secret, 'response' => $token]),
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 5,
        CURLOPT_TIMEOUT => 10,
    ]);
    $body = curl_exec($ch);
    curl_close($ch);

    $result = is_string($body) ? json_decode($body, true) : null;
    if (!is_array($result) || !is_bool($result['success'] ?? null)) {
        proxy_log('contact', 'Turnstile verification unavailable');
        return 'captcha_unavailable';
    }
    if ($result['success'] !== true) {
        $codes = array_filter((array) ($result['error-codes'] ?? []), 'is_string');
        // Our own misconfiguration or a Cloudflare outage, not a spam attempt.
        if (array_intersect($codes, ['missing-input-secret', 'invalid-input-secret', 'internal-error'])) {
            proxy_log('contact', 'Turnstile error: ' . implode(',', $codes));
            return 'captcha_unavailable';
        }
        return 'captcha_invalid';
    }
    if ($hostnames !== [] && !in_array($result['hostname'] ?? '', $hostnames, true)) {
        return 'captcha_invalid';
    }
    return 'ok';
}

/** True for tokens such as "hTqKxWzRbNpLd"; tolerant of long German words and brand names. */
function is_random_word(string $word): bool
{
    $word = preg_replace('/^[^\p{L}]+|[^\p{L}]+$/u', '', $word) ?? '';
    // Addresses, links and hyphenated words are not judged.
    if (!preg_match('/^[\p{L}\d]{9,}$/u', $word)) {
        return false;
    }

    // Erratic upper/lower case: mostly tiny or vowelless pieces between case changes.
    if (preg_match_all('/\p{Ll}\p{Lu}/u', $word) >= 3) {
        preg_match_all('/\p{Lu}+\p{Ll}*|\p{Ll}+/u', $word, $matches);
        $odd = array_filter($matches[0], static fn (string $part): bool =>
            field_length($part) <= 2 || !preg_match('/[aeiouyäöüàâéèêëîïôûù]/iu', $part));
        if (count($odd) / count($matches[0]) > 0.5) {
            return true;
        }
    }

    // Keyboard mashing: hardly any vowels, counting German letter groups as one sound.
    $sounds = function_exists('mb_strtolower') ? mb_strtolower($word, 'UTF-8') : strtolower($word);
    $sounds = str_replace(['sch', 'ch', 'ck', 'tz', 'ph', 'th'], ['s', 'c', 'k', 'z', 'f', 't'], $sounds);
    $sounds = preg_replace('/\d+/', '', $sounds) ?? '';
    $length = field_length($sounds);
    $vowels = preg_match_all('/[aeiouyäöüàâáãåæéèêëęîïíìôóòõøœûùúů]/u', $sounds);
    return $length >= 9
        && $vowels / $length < 0.2
        && preg_match('/[bcdfghjklmnpqrstvwxzßçñčćšžłńśźż]{6,}/u', $sounds) === 1;
}

/** Share of random-looking words (0.0 to 1.0). */
function random_share(string $text): float
{
    $words = preg_split('/\s+/u', $text, -1, PREG_SPLIT_NO_EMPTY) ?: [];
    return $words === [] ? 0.0 : count(array_filter($words, 'is_random_word')) / count($words);
}

/**
 * 0 = inconspicuous, 1 = deliver but mark the subject, 2 or more = reject.
 * One odd name alone never costs a genuine enquiry.
 */
function spam_score(string $name, string $company, string $message): int
{
    return (random_share($name) > 0 ? 1 : 0)
        + (random_share($company) > 0 ? 1 : 0)
        + (random_share($message) >= 0.5 ? 2 : 0);
}

/** Outside the document root where the host allows it, otherwise the temp directory. */
function contact_log_file(string $configuredDir): ?string
{
    $root = is_string($_SERVER['DOCUMENT_ROOT'] ?? null) ? rtrim($_SERVER['DOCUMENT_ROOT'], '/') : '';
    $candidates = $configuredDir !== '' ? [$configuredDir] : [];
    if ($root !== '') {
        $candidates[] = dirname($root) . '/kontaktformular-protokoll';
    }
    $candidates[] = sys_get_temp_dir() . '/kontaktformular-protokoll';

    foreach ($candidates as $dir) {
        if ((@is_dir($dir) || @mkdir($dir, 0700, true)) && @is_writable($dir)) {
            return $dir . '/statistik.json';
        }
    }
    return null;
}

/**
 * Count one outcome per day and language. No IP address, no names, no email
 * addresses, no message text and no time of day are stored.
 */
function count_outcome(string $configuredDir, string $outcome, string $locale): void
{
    $file = contact_log_file($configuredDir);
    $handle = $file !== null ? @fopen($file, 'c+') : false;
    if ($handle === false) {
        proxy_log('contact', 'Outcome counter not writable');
        return;
    }
    if (flock($handle, LOCK_EX)) {
        $days = json_decode(stream_get_contents($handle) ?: '', true);
        $days = is_array($days) ? $days : [];
        $now = new DateTimeImmutable('now', new DateTimeZone('Europe/Zurich'));
        $today = $now->format('Y-m-d');
        $oldest = $now->modify('-' . CONTACT_LOG_RETENTION_DAYS . ' days')->format('Y-m-d');
        $days = array_filter($days, static fn ($day): bool => (string) $day >= $oldest, ARRAY_FILTER_USE_KEY);
        $days[$today][$outcome][$locale] = (int) ($days[$today][$outcome][$locale] ?? 0) + 1;
        ksort($days);
        rewind($handle);
        ftruncate($handle, 0);
        fwrite($handle, json_encode($days, JSON_PRETTY_PRINT) . "\n");
        fflush($handle);
        flock($handle, LOCK_UN);
    }
    fclose($handle);
}
