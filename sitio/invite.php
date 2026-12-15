<?php
// Canjear un código de invitación: crea (o completa) la cuenta con correo + contraseña, sin enviar correos.
// El admin genera el código en Settings; aquí se guarda solo su hash (invites/{email}.codeHash).
// Necesita privado/quantum-gym-sa.json (cuenta de servicio de Firebase), igual que passkey.php.
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
const PROYECTO = 'quantum-gym-1a86a';
const VIGENCIA = 7 * 86400;

function fallo($c, $m) { http_response_code($c); echo json_encode(['error' => $m]); exit; }
function b64u($s) { return rtrim(strtr(base64_encode($s), '+/', '-_'), '='); }
if ($_SERVER['REQUEST_METHOD'] !== 'POST') fallo(405, 'POST only');

$sa = null;
foreach ([dirname(__DIR__, 2), dirname(__DIR__, 3), dirname(__DIR__)] as $d) {
  if (is_readable($d . '/privado/quantum-gym-sa.json')) { $sa = json_decode(file_get_contents($d . '/privado/quantum-gym-sa.json'), true); break; }
}
if (empty($sa['private_key']) || empty($sa['client_email'])) fallo(500, 'Invite codes are not set up on the server yet');

$in = json_decode(file_get_contents('php://input'), true) ?: [];
$email = strtolower(trim((string)($in['email'] ?? '')));
$code = strtoupper(preg_replace('/[^A-Za-z0-9]/', '', (string)($in['code'] ?? '')));
$pw = (string)($in['password'] ?? '');
if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($code) < 6) fallo(400, 'Check your email and code');
if (strlen($pw) < 8) fallo(400, 'Password must have at least 8 characters');

// Freno a fuerza bruta: 10 intentos por correo y por IP cada hora
foreach (['e' . md5($email), 'i' . md5($_SERVER['REMOTE_ADDR'] ?? '')] as $k) {
  $f = sys_get_temp_dir() . '/qg_inv_' . $k . '_' . date('YmdH');
  $n = (int)@file_get_contents($f);
  if ($n >= 10) fallo(429, 'Too many attempts. Try again in an hour.');
  @file_put_contents($f, $n + 1);
}

// Token OAuth de la cuenta de servicio
function google_token($sa) {
  $now = time();
  $jwt = b64u(json_encode(['alg' => 'RS256', 'typ' => 'JWT'])) . '.' . b64u(json_encode([
    'iss' => $sa['client_email'], 'scope' => 'https://www.googleapis.com/auth/cloud-platform',
    'aud' => 'https://oauth2.googleapis.com/token', 'iat' => $now, 'exp' => $now + 3600]));
  openssl_sign($jwt, $sig, $sa['private_key'], OPENSSL_ALGO_SHA256);
  $r = http('https://oauth2.googleapis.com/token', 'POST', http_build_query([
    'grant_type' => 'urn:ietf:params:oauth:grant-type:jwt-bearer', 'assertion' => $jwt . '.' . b64u($sig)]), null, 'application/x-www-form-urlencoded');
  if (empty($r[1]['access_token'])) fallo(500, 'Server could not authenticate with Firebase');
  return $r[1]['access_token'];
}
function http($url, $method, $body, $tok, $ct = 'application/json') {
  $ch = curl_init($url);
  $h = ['Content-Type: ' . $ct]; if ($tok) $h[] = 'Authorization: Bearer ' . $tok;
  curl_setopt_array($ch, [CURLOPT_CUSTOMREQUEST => $method, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 20, CURLOPT_HTTPHEADER => $h]);
  if ($body !== null) curl_setopt($ch, CURLOPT_POSTFIELDS, is_string($body) ? $body : json_encode($body));
  $res = curl_exec($ch); $code = curl_getinfo($ch, CURLINFO_HTTP_CODE); curl_close($ch);
  return [$code, json_decode((string)$res, true)];
}
$tok = google_token($sa);

// Leer la invitación
$doc = 'https://firestore.googleapis.com/v1/projects/' . PROYECTO . '/databases/(default)/documents/invites/' . rawurlencode($email);
[$c, $inv] = http($doc, 'GET', null, $tok);
if ($c !== 200) fallo(404, 'No invitation for this email');
$hash = $inv['fields']['codeHash']['stringValue'] ?? '';
$at = (int)($inv['fields']['codeAt']['integerValue'] ?? 0);
if (!$hash || !hash_equals($hash, hash('sha256', $code))) fallo(401, 'Code not valid');
if ($at && time() - intdiv($at, 1000) > VIGENCIA) fallo(401, 'Code expired. Ask for a new one.');

// Crear o completar la cuenta
$base = 'https://identitytoolkit.googleapis.com/v1/projects/' . PROYECTO;
[$c, $look] = http($base . '/accounts:lookup', 'POST', ['email' => [$email]], $tok);
$uid = $look['users'][0]['localId'] ?? null;
if ($uid) [$c, $r] = http($base . '/accounts:update', 'POST', ['localId' => $uid, 'password' => $pw, 'emailVerified' => true], $tok);
else [$c, $r] = http($base . '/accounts', 'POST', ['email' => $email, 'password' => $pw, 'emailVerified' => true], $tok);
if ($c !== 200) fallo(502, 'Could not create the account (' . ($r['error']['message'] ?? $c) . ')');

// Código de un solo uso: borrarlo
http($doc . '?updateMask.fieldPaths=codeHash&updateMask.fieldPaths=codeAt', 'PATCH', ['fields' => new stdClass()], $tok);
echo json_encode(['ok' => true]);
