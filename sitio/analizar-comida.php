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
$modo = $in['modo'] ?? 'foto';
if (!$token || (!in_array($modo, ['calcular', 'series', 'coach', 'ayuda']) && !$img)) fallo(400, 'Faltan datos');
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
$pista = !empty($in['pista']) ? ' Hint from the person: ' . mb_substr($in['pista'], 0, 120) : '';
if ($modo === 'detectar') {
  if (!preg_match('#^data:(image/(jpeg|png|webp));base64,(.+)$#', $img, $m)) fallo(400, 'Formato de imagen no válido');
  $sistema = 'You are a nutritionist. Identify each separate food or drink in the photo so the person can tell you the real portion. Reply ONLY with valid JSON: '
    . '{"nombre": short meal name (max 60 chars), "items": [{"nombre": food name in English, "pregunta": a short natural question in English about the amount, e.g. "How much chicken?" or "How many eggs?", '
    . '"unidad": the most natural unit for the person: "g", "pieces", "cups", "tbsp", "slices" or "ml", "estimado": your best estimate as a number in that unit, '
    . '"opciones": three typical amounts in that unit from small to large}]}. Max 6 items. Include likely hidden items only if visible (sauce, oil). If it is not food, reply {"error":"no es comida"}.';
  $content = [['type' => 'image', 'source' => ['type' => 'base64', 'media_type' => $m[1], 'data' => $m[3]]], ['type' => 'text', 'text' => 'List the foods in this meal.' . $pista]];
} elseif ($modo === 'equipo') {
  if (!preg_match('#^data:(image/(jpeg|png|webp));base64,(.+)$#', $img, $m)) fallo(400, 'Formato de imagen no válido');
  $lista = [];
  foreach (array_slice(is_array($in['ejercicios'] ?? null) ? $in['ejercicios'] : [], 0, 150) as $e) $lista[] = preg_replace('/[^A-Za-z0-9_]/', '', (string)($e['id'] ?? '')) . ': ' . mb_substr((string)($e['name'] ?? ''), 0, 60);
  $sistema = 'You identify gym equipment from a photo and the main strength exercise done on it. Reply ONLY with valid JSON: '
    . '{"equipo": short name of the machine in English, "match_id": the id from the list below if one exercise in it is clearly the same movement on the same kind of equipment, else null, '
    . '"nombre": exercise name in English (max 50 chars, e.g. "Chest press machine"), "grupo": one of Legs, Calves, Chest, Back, Shoulders, Biceps, Triceps, Core, '
    . '"tipo": "C" for compound (multi-joint) or "A" for isolation, "salto_kg": typical weight step (number, 5 for plate-loaded or stack machines, 2.5 for barbells, 2 for dumbbells), "nota": one short sentence in English}. '
    . 'If it is not gym equipment, reply {"error":"not gym equipment"}. Existing exercises:' . "\n" . implode("\n", $lista);
  $content = [['type' => 'image', 'source' => ['type' => 'base64', 'media_type' => $m[1], 'data' => $m[3]]], ['type' => 'text', 'text' => 'What machine is this?']];
} elseif ($modo === 'series') {
  $texto = mb_substr(trim((string)($in['texto'] ?? '')), 0, 800);
  if ($texto === '') fallo(400, 'Faltan datos');
  $lista = [];
  foreach (array_slice(is_array($in['ejercicios'] ?? null) ? $in['ejercicios'] : [], 0, 150) as $e) $lista[] = preg_replace('/[^A-Za-z0-9_]/', '', (string)($e['id'] ?? '')) . ': ' . mb_substr((string)($e['name'] ?? ''), 0, 60);
  $sistema = 'You turn a dictated gym log (Spanish or English, possibly with speech-to-text errors) into sets. Reply ONLY with valid JSON: '
    . '{"bloques": [{"ex_id": id from the list below that best matches the exercise said, or null if none, "nombre": exercise as said, "sets": [{"w": weight in kg (number, 0 for bodyweight; convert lb to kg), "r": reps (integer, or null if not said)}]}]}. Phrases like "this exercise" / "este ejercicio" mean the current exercise. '
    . 'If the person says "3 sets of 10 with 40 kg", output 3 identical sets. If no exercise is named, use ex_id "' . preg_replace('/[^A-Za-z0-9_]/', '', (string)($in['actual'] ?? '')) . '". Exercises:' . "\n" . implode("\n", $lista);
  $content = [['type' => 'text', 'text' => $texto]];
} elseif ($modo === 'coach') {
  $preg = mb_substr(trim((string)($in['pregunta'] ?? '')), 0, 500);
  if ($preg === '') fallo(400, 'Faltan datos');
  $datos = mb_substr(json_encode($in['datos'] ?? new stdClass(), JSON_UNESCAPED_UNICODE), 0, 12000);
  $sistema = 'You are a warm, direct performance coach inside a personal habits app. Use ONLY the data given (habits with 30-day %, streaks, weekly tasks, goals with steps, daily energy/focus/motivation 1-5). '
    . 'Answer in the language of the question, in at most 150 words, starting with what to do. Rules: max 3 new habits at a time; 70% weekly adherence before adding a new area; a habit is installed after 3 weeks at 80%. '
    . 'Never give medical, medication or supplement dosage advice; suggest a professional for persistent symptoms. Reply ONLY with JSON: {"respuesta": "your answer"}.';
  $content = [['type' => 'text', 'text' => "Question: " . $preg . "\nData: " . $datos]];
} elseif ($modo === 'ayuda') {
  $preg = mb_substr(trim((string)($in['pregunta'] ?? '')), 0, 600);
  if ($preg === '') fallo(400, 'Faltan datos');
  $guia = mb_substr((string)($in['guia'] ?? ''), 0, 8000);
  $hist = mb_substr((string)($in['historial'] ?? ''), 0, 3000);
  $sistema = 'You are the in-app help assistant of "Quantum Performance", a web app for strength training, nutrition, body tracking and habits. '
    . 'Explain step by step how to do things in the app, using ONLY the app guide below; name buttons and screens exactly as in the guide (the app UI is in English). '
    . 'Answer in the language of the question, briefly (max 120 words), with numbered steps when useful. If the app cannot do it, or you are not sure, say so honestly and set "sugerir_feedback": true so the user can send it as a feature request. '
    . 'Never give medical, medication or supplement dosage advice. Reply ONLY with JSON: {"respuesta": "...", "sugerir_feedback": true|false}. App guide: ' . $guia;
  $content = [['type' => 'text', 'text' => ($hist ? "Earlier in this chat:\n" . $hist . "\n\n" : '') . "Question: " . $preg]];
} elseif ($modo === 'suplemento') {
  if (!preg_match('#^data:(image/(jpeg|png|webp));base64,(.+)$#', $img, $m)) fallo(400, 'Formato de imagen no válido');
  $sistema = 'You read supplement labels. Reply ONLY with valid JSON: {"nombre": product name in English (max 60 chars), "marca": brand or "", '
    . '"etiqueta": what the label states as serving and amount per serving, short, e.g. "1 capsule: 1000 mg fish oil" or ""}. Copy only what is printed; do not recommend doses. If it is not a supplement, reply {"error":"not a supplement"}.';
  $content = [['type' => 'image', 'source' => ['type' => 'base64', 'media_type' => $m[1], 'data' => $m[3]]], ['type' => 'text', 'text' => 'Read this supplement label.']];
} elseif ($modo === 'calcular') {
  $items = array_slice(is_array($in['items'] ?? null) ? $in['items'] : [], 0, 10);
  $lista = [];
  foreach ($items as $it) $lista[] = mb_substr((string)($it['nombre'] ?? ''), 0, 60) . ': ' . (float)($it['cantidad'] ?? 0) . ' ' . mb_substr((string)($it['unidad'] ?? ''), 0, 10);
  $extra = mb_substr((string)($in['extra'] ?? ''), 0, 200);
  if (!$lista && !$extra) fallo(400, 'Faltan porciones');
  $sistema = 'You are a nutritionist. Calculate nutrition from the exact portions given, using standard food composition values (cooked weights unless stated). Reply ONLY with valid JSON: '
    . '{"nombre": short meal name in English (max 60 chars), "kcal": integer, "proteina_g": number, "carbohidratos_g": number, "grasa_g": number, '
    . '"items": one entry per portion line, in the same order, [{"nombre": string, "kcal": integer, "proteina_g": number, "carbohidratos_g": number, "grasa_g": number}], "confianza": "alta", "media" or "baja", "nota": one short sentence in English on any assumption}.';
  $content = [['type' => 'text', 'text' => "Portions:\n" . implode("\n", $lista) . ($extra ? "\nAlso: " . $extra : '') . $pista]];
} else {
  if (!preg_match('#^data:(image/(jpeg|png|webp));base64,(.+)$#', $img, $m)) fallo(400, 'Formato de imagen no válido');
  $sistema = 'Eres un nutricionista. Estimas el contenido de una comida a partir de una foto. Responde SOLO con JSON válido con las claves "nombre" (in English), "kcal", "proteina_g", "carbohidratos_g", "grasa_g", "confianza" ("alta","media","baja"), "nota" (English). Si no es comida, devuelve {"error":"no es comida"}.';
  $content = [['type' => 'image', 'source' => ['type' => 'base64', 'media_type' => $m[1], 'data' => $m[3]]], ['type' => 'text', 'text' => 'Estimate this meal.' . $pista . (!empty($in['respuestas']) ? ' Portion answers: ' . mb_substr($in['respuestas'], 0, 600) : '')]];
}
$sistema .= ' All numbers must be plain JSON numbers (e.g. 650 or 42.5): no arithmetic, no ranges, no units, no comments. Output the JSON object only.';
function llamar($KEY, $sistema, $mensajes) {
  $body = ['model' => MODELO, 'max_tokens' => 1500, 'system' => $sistema, 'messages' => $mensajes];
  $ch = curl_init('https://api.anthropic.com/v1/messages');
  curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 60,
    CURLOPT_HTTPHEADER => ['content-type: application/json', 'x-api-key: ' . $KEY, 'anthropic-version: 2023-06-01'],
    CURLOPT_POSTFIELDS => json_encode($body)]);
  $res = curl_exec($ch); $code = curl_getinfo($ch, CURLINFO_HTTP_CODE); curl_close($ch);
  if (!$res || $code !== 200) fallo(502, 'La IA no respondió (' . $code . ')');
  $j = json_decode($res, true); $txt = '';
  foreach (($j['content'] ?? []) as $b) if (($b['type'] ?? '') === 'text') $txt .= $b['text'];
  return $txt;
}
function leer_json($txt) {
  $t = preg_replace('/^```(?:json)?\s*|\s*```$/m', '', trim($txt));
  $a = strpos($t, '{'); $b = strrpos($t, '}');
  if ($a === false || $b === false) return null;
  $t = substr($t, $a, $b - $a + 1);
  $out = json_decode($t, true);
  if (is_array($out)) return $out;
  // Arreglos comunes: comas finales, sumas simples ("300 + 250"), rangos ("1-2" → 1.5)
  $t = preg_replace('/,\s*([}\]])/', '$1', $t);
  $t = preg_replace_callback('/:\s*(-?\d+(?:\.\d+)?(?:\s*[+]\s*\d+(?:\.\d+)?)+)/', function ($m) { return ': ' . array_sum(array_map('floatval', preg_split('/\s*\+\s*/', trim($m[1])))); }, $t);
  $t = preg_replace_callback('/:\s*(\d+(?:\.\d+)?)\s*[-–]\s*(\d+(?:\.\d+)?)(?=\s*[,}])/', function ($m) { return ': ' . (((float)$m[1] + (float)$m[2]) / 2); }, $t);
  $out = json_decode($t, true);
  return is_array($out) ? $out : null;
}
$mensajes = [['role' => 'user', 'content' => $content]];
$txt = llamar($KEY, $sistema, $mensajes);
$out = leer_json($txt);
if (!$out) {
  @file_put_contents(sys_get_temp_dir() . '/qg_ia_mala.txt', date('c') . "\n" . $txt);
  $mensajes[] = ['role' => 'assistant', 'content' => $txt ?: '{}'];
  $mensajes[] = ['role' => 'user', 'content' => 'That was not valid JSON. Reply again with ONLY the JSON object, plain numbers, nothing else.'];
  $out = leer_json(llamar($KEY, $sistema, $mensajes));
}
if (!$out) fallo(502, 'Respuesta de la IA no válida');
foreach (['kcal', 'proteina_g', 'carbohidratos_g', 'grasa_g'] as $k) if (isset($out[$k]) && !is_numeric($out[$k])) $out[$k] = (float)preg_replace('/[^0-9.]/', '', (string)$out[$k]);
echo json_encode($out, JSON_UNESCAPED_UNICODE);
