<?php
// Ingreso con Face ID / huella (passkeys, WebAuthn) para Quantum · Performance Records.
// - Registrar: la persona ya tiene sesión de Firebase; se guarda su llave pública en privado/passkeys/.
// - Entrar: se verifica la firma del dispositivo y se emite un "custom token" de Firebase para su mismo uid.
// Necesita, fuera de public_html, junto a quantum-gym.php:
//   privado/quantum-gym-sa.json  (Firebase > Configuración del proyecto > Cuentas de servicio > Generar nueva clave privada)
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
const PROYECTO = 'quantum-gym-1a86a';
const RP_ID = 'fit.quantuminnovations.group';
const ORIGEN = 'https://fit.quantuminnovations.group';

function fallo($c, $m) { http_response_code($c); echo json_encode(['error' => $m]); exit; }
function b64u_dec($s) { return base64_decode(strtr($s, '-_', '+/') . str_repeat('=', (4 - strlen($s) % 4) % 4)); }
function b64u_enc($s) { return rtrim(strtr(base64_encode($s), '+/', '-_'), '='); }

$priv = null;
foreach ([dirname(__DIR__, 2) . '/privado', dirname(__DIR__, 3) . '/privado', dirname(__DIR__) . '/privado'] as $d) {
  if (is_dir($d) && is_readable($d . '/quantum-gym.php')) { $priv = $d; break; }
}
$saFile = $priv ? $priv . '/quantum-gym-sa.json' : null;
if (($_GET['estado'] ?? '') === '1') { echo json_encode(['privado' => (bool)$priv, 'cuenta_servicio' => $saFile && is_readable($saFile)]); exit; }
if ($_SERVER['REQUEST_METHOD'] !== 'POST') fallo(405, 'POST only');
if (!$priv) fallo(500, 'Private folder not found');
$dir = $priv . '/passkeys';
if (!is_dir($dir) && !@mkdir($dir, 0700)) fallo(500, 'Cannot create passkeys folder');

$in = json_decode(file_get_contents('php://input'), true) ?: [];
$accion = $in['accion'] ?? '';

// --- Retos de un solo uso (5 min) ---
function reto_nuevo($dueno) {
  $c = random_bytes(32); $id = bin2hex(random_bytes(12));
  file_put_contents(sys_get_temp_dir() . '/qg_reto_' . $id, json_encode(['c' => b64u_enc($c), 'd' => $dueno, 't' => time()]));
  return [$id, b64u_enc($c)];
}
function reto_usar($id) {
  $f = sys_get_temp_dir() . '/qg_reto_' . preg_replace('/[^a-f0-9]/', '', (string)$id);
  if (!is_readable($f)) fallo(400, 'Challenge expired, try again');
  $r = json_decode(file_get_contents($f), true); @unlink($f);
  if (!$r || time() - $r['t'] > 300) fallo(400, 'Challenge expired, try again');
  return $r;
}
// --- Sesión de Firebase (para registrar) ---
function uid_de_token($token) {
  $p = explode('.', (string)$token);
  if (count($p) !== 3) fallo(401, 'Invalid session');
  $h = json_decode(b64u_dec($p[0]), true); $c = json_decode(b64u_dec($p[1]), true);
  if (($h['alg'] ?? '') !== 'RS256' || empty($h['kid'])) fallo(401, 'Invalid session');
  $cache = sys_get_temp_dir() . '/qg_certs.json';
  $certs = (is_readable($cache) && filemtime($cache) > time() - 3600) ? json_decode(file_get_contents($cache), true) : null;
  if (!$certs || empty($certs[$h['kid']])) {
    $raw = @file_get_contents('https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com');
    $certs = $raw ? json_decode($raw, true) : null;
    if ($certs) @file_put_contents($cache, $raw);
  }
  if (empty($certs[$h['kid']])) fallo(401, 'Could not verify session');
  $now = time();
  if (openssl_verify($p[0] . '.' . $p[1], b64u_dec($p[2]), $certs[$h['kid']], OPENSSL_ALGO_SHA256) !== 1
      || ($c['aud'] ?? '') !== PROYECTO || ($c['iss'] ?? '') !== 'https://securetoken.google.com/' . PROYECTO
      || ($c['exp'] ?? 0) < $now || empty($c['sub'])) fallo(401, 'Invalid or expired session');
  return ['uid' => $c['sub'], 'email' => $c['email'] ?? ''];
}
// --- Datos del cliente (clientDataJSON) ---
function revisar_cliente($b64, $tipo, $reto) {
  $cd = json_decode(b64u_dec($b64), true);
  if (!$cd || ($cd['type'] ?? '') !== $tipo) fallo(400, 'Wrong ceremony type');
  if (!hash_equals($reto, (string)($cd['challenge'] ?? ''))) fallo(400, 'Challenge does not match');
  if (($cd['origin'] ?? '') !== ORIGEN) fallo(400, 'Wrong origin');
}
function revisar_auth_data($ad) {
  if (strlen($ad) < 37) fallo(400, 'Bad authenticator data');
  if (!hash_equals(hash('sha256', RP_ID, true), substr($ad, 0, 32))) fallo(400, 'Wrong site');
  $flags = ord($ad[32]);
  if (!($flags & 0x01) || !($flags & 0x04)) fallo(400, 'Face ID / user verification required');
  return unpack('N', substr($ad, 33, 4))[1];
}
function archivo_cred($id) { global $dir; return $dir . '/' . hash('sha256', $id) . '.json'; }

if ($accion === 'registro-opciones') {
  $u = uid_de_token($in['token'] ?? '');
  [$id, $c] = reto_nuevo($u['uid']);
  echo json_encode(['reto_id' => $id, 'challenge' => $c, 'rp' => ['id' => RP_ID, 'name' => 'Quantum Performance'],
    'user' => ['id' => b64u_enc($u['uid']), 'name' => $u['email'] ?: $u['uid'], 'displayName' => $in['nombre'] ?? ($u['email'] ?: 'Quantum')]]);
  exit;
}
if ($accion === 'registro') {
  $u = uid_de_token($in['token'] ?? '');
  $r = reto_usar($in['reto_id'] ?? '');
  if ($r['d'] !== $u['uid']) fallo(400, 'Challenge does not match');
  revisar_cliente($in['clientDataJSON'] ?? '', 'webauthn.create', $r['c']);
  $cont = revisar_auth_data(b64u_dec($in['authenticatorData'] ?? ''));
  $spki = b64u_dec($in['publicKey'] ?? '');
  if (strlen($spki) < 40) fallo(400, 'Missing public key');
  $pem = "-----BEGIN PUBLIC KEY-----\n" . chunk_split(base64_encode($spki), 64, "\n") . "-----END PUBLIC KEY-----\n";
  if (!openssl_pkey_get_public($pem)) fallo(400, 'Invalid public key');
  $credId = (string)($in['id'] ?? '');
  if ($credId === '' || strlen($credId) > 1400) fallo(400, 'Invalid credential id');
  file_put_contents(archivo_cred($credId), json_encode(['uid' => $u['uid'], 'pem' => $pem, 'cont' => $cont, 'creado' => time()]));
  echo json_encode(['ok' => true]);
  exit;
}
if ($accion === 'entrar-opciones') {
  [$id, $c] = reto_nuevo('');
  echo json_encode(['reto_id' => $id, 'challenge' => $c, 'rpId' => RP_ID]);
  exit;
}
if ($accion === 'entrar') {
  if (!$saFile || !is_readable($saFile)) fallo(500, 'Face ID sign-in is not set up on the server yet');
  $r = reto_usar($in['reto_id'] ?? '');
  $credId = (string)($in['id'] ?? '');
  $f = archivo_cred($credId);
  if (!is_readable($f)) fallo(404, 'This passkey is not registered. Sign in with email and set up Face ID in Settings.');
  $cred = json_decode(file_get_contents($f), true);
  revisar_cliente($in['clientDataJSON'] ?? '', 'webauthn.get', $r['c']);
  $ad = b64u_dec($in['authenticatorData'] ?? '');
  $cont = revisar_auth_data($ad);
  $firmado = $ad . hash('sha256', b64u_dec($in['clientDataJSON']), true);
  if (openssl_verify($firmado, b64u_dec($in['signature'] ?? ''), $cred['pem'], OPENSSL_ALGO_SHA256) !== 1) fallo(401, 'Signature not valid');
  if ($cont > 0 && $cont <= ($cred['cont'] ?? 0)) fallo(401, 'Passkey counter error');
  $cred['cont'] = $cont; $cred['usado'] = time();
  file_put_contents($f, json_encode($cred));
  // Custom token de Firebase firmado con la cuenta de servicio
  $sa = json_decode(file_get_contents($saFile), true);
  if (empty($sa['private_key']) || empty($sa['client_email'])) fallo(500, 'Service account file is incomplete');
  $now = time();
  $hdr = b64u_enc(json_encode(['alg' => 'RS256', 'typ' => 'JWT']));
  $pl = b64u_enc(json_encode(['iss' => $sa['client_email'], 'sub' => $sa['client_email'],
    'aud' => 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit',
    'iat' => $now, 'exp' => $now + 3600, 'uid' => $cred['uid']]));
  if (!openssl_sign($hdr . '.' . $pl, $sig, $sa['private_key'], OPENSSL_ALGO_SHA256)) fallo(500, 'Could not sign session');
  echo json_encode(['customToken' => $hdr . '.' . $pl . '.' . b64u_enc($sig)]);
  exit;
}
fallo(400, 'Unknown action');
