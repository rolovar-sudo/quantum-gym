<?php
// Exporta el feedback de todos los usuarios para la revisión semanal (solo lectura).
// Acceso con ?t=<token>; aquí solo se guarda el hash del token. Lee Firestore con la cuenta de servicio.
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Robots-Tag: noindex');
const PROYECTO = 'quantum-gym-1a86a';
const TOKEN_HASH = '1cebeaf7435b1eb32639122b9c0845529574f749c05ab4b9454754165e50d45f';
function fallo($c, $m) { echo json_encode(["error" => $m, "code" => $c]); exit; }
function b64u($s) { return rtrim(strtr(base64_encode($s), '+/', '-_'), '='); }
if (!hash_equals(TOKEN_HASH, hash('sha256', (string)($_GET['t'] ?? '')))) { sleep(1); fallo(403, 'Forbidden ' . strlen((string)($_GET['t'] ?? '')) . ' ' . substr(hash('sha256', (string)($_GET['t'] ?? '')), 0, 6)); }
$sa = null;
foreach ([dirname(__DIR__, 2), dirname(__DIR__, 3), dirname(__DIR__)] as $d) {
  if (is_readable($d . '/privado/quantum-gym-sa.json')) { $sa = json_decode(file_get_contents($d . '/privado/quantum-gym-sa.json'), true); break; }
}
if (empty($sa['private_key'])) fallo(500, 'Service account missing');
function http($url, $method, $body, $tok, $ct = 'application/json') {
  $ch = curl_init($url); $h = ['Content-Type: ' . $ct]; if ($tok) $h[] = 'Authorization: Bearer ' . $tok;
  curl_setopt_array($ch, [CURLOPT_CUSTOMREQUEST => $method, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 25, CURLOPT_HTTPHEADER => $h]);
  if ($body !== null) curl_setopt($ch, CURLOPT_POSTFIELDS, is_string($body) ? $body : json_encode($body));
  $res = curl_exec($ch); $code = curl_getinfo($ch, CURLINFO_HTTP_CODE); curl_close($ch);
  return [$code, json_decode((string)$res, true)];
}
$now = time();
$jwt = b64u(json_encode(['alg' => 'RS256', 'typ' => 'JWT'])) . '.' . b64u(json_encode(['iss' => $sa['client_email'], 'scope' => 'https://www.googleapis.com/auth/datastore', 'aud' => 'https://oauth2.googleapis.com/token', 'iat' => $now, 'exp' => $now + 3600]));
openssl_sign($jwt, $sig, $sa['private_key'], OPENSSL_ALGO_SHA256);
[, $t] = http('https://oauth2.googleapis.com/token', 'POST', http_build_query(['grant_type' => 'urn:ietf:params:oauth:grant-type:jwt-bearer', 'assertion' => $jwt . '.' . b64u($sig)]), null, 'application/x-www-form-urlencoded');
if (empty($t['access_token'])) fallo(500, 'Auth failed');
$tok = $t['access_token'];
$base = 'https://firestore.googleapis.com/v1/projects/' . PROYECTO . '/databases/(default)/documents';
[$c, $rows] = http($base . ':runQuery', 'POST', ['structuredQuery' => ['from' => [['collectionId' => 'feedback', 'allDescendants' => true]]]], $tok);
if ($c !== 200) fallo(502, 'Query failed');
$dias = max(1, min(365, (int)($_GET['dias'] ?? 8)));
$desde = gmdate('Y-m-d\TH:i:s', $now - $dias * 86400);
$nombres = []; $out = [];
foreach ($rows as $r) {
  if (empty($r['document'])) continue;
  $f = $r['document']['fields'] ?? []; $v = fn($k) => $f[$k]['stringValue'] ?? '';
  if ($v('at') < $desde) continue;
  preg_match('~/users/([^/]+)/feedback/~', $r['document']['name'], $m); $uid = $m[1] ?? '';
  if ($uid && !isset($nombres[$uid])) {
    [$cu, $u] = http($base . '/users/' . rawurlencode($uid), 'GET', null, $tok);
    $n = $u['fields']['name']['stringValue'] ?? 'User'; $nombres[$uid] = explode(' ', trim($n))[0] ?: 'User';
  }
  $out[] = ['fecha' => $v('at'), 'persona' => $nombres[$uid] ?? 'User', 'tipo' => $v('kind'), 'mensaje' => $v('message'), 'pantalla' => $v('tab'), 'respuesta_ia' => $v('answer'), 'pantalla_px' => $v('screen')];
}
usort($out, fn($a, $b) => strcmp($b['fecha'], $a['fecha']));
echo json_encode(['desde' => $desde, 'total' => count($out), 'items' => $out], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
