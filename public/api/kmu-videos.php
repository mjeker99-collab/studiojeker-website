<?php
declare(strict_types=1);

require_once __DIR__ . '/proxy-errors.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET') {
  header('Allow: GET');
  proxy_client_error(405, 'kmu-videos', 'Unsupported method');
}

// Fixed singleton and published perspective. Drafts must never reach the public site.
$query = '*[_id == "kmuVideos" && _type == "kmuVideos"][0]';
$url = 'https://tgx6e6jg.api.sanity.io/v2025-01-01/data/query/production?' .
  http_build_query(['query' => $query, 'perspective' => 'published']);
$ch = curl_init($url);
if ($ch === false) {
  proxy_client_error(500, 'kmu-videos', 'Could not initialise upstream request');
}
curl_setopt_array($ch, [
  CURLOPT_RETURNTRANSFER => true,
  CURLOPT_CONNECTTIMEOUT => 8,
  CURLOPT_TIMEOUT => 15,
  CURLOPT_HTTPHEADER => ['Accept: application/json'],
]);
$body = curl_exec($ch);
$status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
curl_close($ch);
if ($body === false || $status !== 200) {
  proxy_client_error(502, 'kmu-videos', 'Sanity request failed', ['http' => $status]);
}
$data = json_decode($body, true);
if (!is_array($data) || !array_key_exists('result', $data)) {
  proxy_client_error(502, 'kmu-videos', 'Invalid Sanity response');
}
echo json_encode(['ok' => true, 'document' => $data['result']]);
