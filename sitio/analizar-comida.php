<?php
// Estima calorías y proteína de la foto de una comida con la API de Claude.
// Solo responde a usuarios con sesión de Firebase válida del proyecto. La clave vive FUERA de public_html:
//   /home/<usuario-cpanel>/privado/quantum-gym.php  con  <?php return ['anthropic_key' => 'sk-ant-...'];
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
const PROYECTO = 'quantum-gym-1a86a';
const MODELO = 'claude-sonnet-5-5';
const TOPE_DIARIO = 60;

function fallo($c, $m) { http_response_code($c); echo json_encode(['error' => $m]); exit; }

$cfgFile = null;
foreach ([dirname(__DIR__, 2) . '/privado/quantum-gym.php', dirname(__DIR__, 3) . '/privado/quantum-gym.php', dirname(__DIR__) . '/privado/quantum-gym.php'] as $f) {
  if (is_readable($f)) { $cfgFile = $f; break; }
}
if (($_GET['estado'] ?? '') === '1') { $k = $cfgFile ? ((include $cfgFile)['anthropic_key'] ?? '') : ''; echo json_encode(['archivo' => (bool)$cfgFile, 'clave' => strlen($k) > 20]); exit; }
if ($_SERVER['REQUEST_METHOD'] !== 'POST') fallo(405, 'Solo POST');
if (!$cfgFile) fallo(500, 'Falta el archivo privado/quantum-gym.php con la clave de la API');
$cfg = include $cfgFile;
$KEY = $cfg['anthropic_key'] ?? '';
if (!$KEY) fallo(500, 'La clave de la API está vacía');

$in = json_decode(file_get_contents('php://input'), true);
$token = $in['token'] ?? '';
$img = $in['imagen'] ?? '';
if (!$token || !$img) fallo(400, 'Faltan datos');
if (strlen($img) > 1500000) fallo(413, 'Imagen demasiado grande');

// --- Verificar el token de Firebase (RS256, certificados públicos de Google) ---
function b64u($s) { return base64_decode(strtr($s, '-_', '+/') . str_repeat('=', (4 - strlen($s) % 4) % 4)); }
$p = explode('.', $token);
if (count($p) !== 3) fallo(401, 'Sesión no válida');
$h = json_decode(b64u($p[0]), true); $c = json_decode(b64u($p[1]), true);
if (($h['alg'] ?? '') !== 'RS256' || empty($h['kid'])) fallo(401, 'Sesión no válida');
$cache = sys_get_temp_dir() . '/qg_certs.json';
$certs = (is_readable($cache) && filemtime($cache) > time() - 3600) ? json_decode(file_get_contents($cache), true) : null;
if (!$certs || empty($certs[$h['kid']])) {
  $raw = @file_get_contents('https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com');
  $certs = $raw ? json_decode($raw, true) : null;
  if ($certs) @file_put_contents($cache, $raw);
}
if (empty($certs[$h['kid']])) fallo(401, 'No se pudo verificar la sesión');
$ok = openssl_verify($p[0] . '.' . $p[1], b64u($p[2]), $certs[$h['kid']], OPENSSL_ALGO_SHA256);
$now = time();
if ($ok !== 1 || ($c['aud'] ?? '') !== PROYECTO || ($c['iss'] ?? '') !== 'https://securetoken.google.com/' . PROYECTO
    || ($c['exp'] ?? 0) < $now || ($c['iat'] ?? $now + 1) > $now + 60 || empty($c['sub'])) fallo(401, 'Sesión no válida o vencida');
$uid = preg_replace('/[^A-Za-z0-9]/', '', $c['sub']);

// --- Cupo diario por persona ---
$cupo = sys_get_temp_dir() . '/qg_cupo_' . $uid . '_' . date('Ymd');
$n = (int)@file_get_contents($cupo);
if ($n >= TOPE_DIARIO) fallo(429, 'Llegaste al máximo de análisis de hoy');
@file_put_contents($cupo, $n + 1);

// --- Llamar a Claude ---
if (!preg_match('#^data:(image/(jpeg|png|webp));base64,(.+)$#', $img, $m)) fallo(400, 'Formato de imagen no válido');
$sistema = 'Eres un nutricionista. Estimas el contenido de una comida a partir de una foto. Responde SOLO con JSON válido, sin texto extra, con estas claves: '
  . '"nombre" (descripción breve in English, max 60 characters), "kcal" (número entero), "proteina_g" (número), "carbohidratos_g" (número), "grasa_g" (número), '
  . '"confianza" ("alta", "media" o "baja"), "nota" (one sentence in English on what you assumed, e.g. portion size) '
  . 'y "preguntas": lista (0 a 3) de preguntas cortas in English sobre porciones que no se ven claras en la foto y que cambian mucho las calorías o la proteína '
  . '(e.g. "How many eggs?", "How many cups of rice?", "Grams of chicken?", "Was it cooked with oil?"). Usa [] si la foto es clara o si la persona ya respondió. '
  . 'Si la persona da respuestas, úsalas como verdad para recalcular. Si no es comida, devuelve {"error":"no es comida"}.';
$body = [
  'model' => MODELO, 'max_tokens' => 600, 'system' => $sistema,
  'messages' => [[ 'role' => 'user', 'content' => [
    ['type' => 'image', 'source' => ['type' => 'base64', 'media_type' => $m[1], 'data' => $m[3]]],
    ['type' => 'text', 'text' => 'Estimate this meal.' . (!empty($in['pista']) ? ' Hint from the person: ' . mb_substr($in['pista'], 0, 120) : '')
      . (!empty($in['respuestas']) ? ' Portion answers from the person: ' . mb_substr($in['respuestas'], 0, 600) : '')]
  ]]]
];
$ch = curl_init('https://api.anthropic.com/v1/messages');
curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 60,
  CURLOPT_HTTPHEADER => ['content-type: application/json', 'x-api-key: ' . $KEY, 'anthropic-version: 2023-06-01'],
  CURLOPT_POSTFIELDS => json_encode($body)]);
$res = curl_exec($ch); $code = curl_getinfo($ch, CURLINFO_HTTP_CODE); curl_close($ch);
if (!$res || $code !== 200) fallo(502, 'La IA no respondió (' . $code . ')');
$j = json_decode($res, true);
$txt = $j['content'][0]['text'] ?? '';
if (preg_match('/\{.*\}/s', $txt, $mm)) $txt = $mm[0];
$out = json_decode($txt, true);
if (!is_array($out)) fallo(502, 'Respuesta de la IA no válida');
echo json_encode($out, JSON_UNESCAPED_UNICODE);
