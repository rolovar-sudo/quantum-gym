<?php
// Recibe peso, composición y métricas diarias del Apple Watch desde un Atajo de iPhone (Apple Health)
// y los deja en la bandeja de la persona; la app los pasa a body/ y health/.
// No usa credenciales: Firestore solo acepta la escritura si el token personal existe (reglas: scaleInbox).
header('Content-Type: text/plain; charset=utf-8');
date_default_timezone_set('Europe/Amsterdam');
const PROYECTO = 'quantum-gym-1a86a';
const API_KEY = 'AIzaSyDvzrPlV5Qlz2oho4b_mT-7PwvNBEfBUwM';
if ($_SERVER['REQUEST_METHOD'] !== 'POST') { http_response_code(405); exit('Use POST'); }
$raw = file_get_contents('php://input');
$in = json_decode($raw, true);
if (!is_array($in)) $in = $_POST;
$token = preg_replace('/[^A-Za-z0-9]/', '', (string)($in['token'] ?? ''));
if (strlen($token) !== 32) { http_response_code(400); exit('Invalid token'); }
function num($v) { if ($v === null || $v === '') return null; if (is_numeric($v)) return (float)$v; $v = str_replace(',', '.', (string)$v); return preg_match('/-?\d+(\.\d+)?/', $v, $m) ? (float)$m[0] : null; }
// Atajos puede mandar una lista ("8.432 count\n1.200 count") o el número con su unidad.
function nums($v, $miles) {
  if (is_array($v)) { $o = []; foreach ($v as $x) $o = array_merge($o, nums($x, $miles)); return $o; }
  if ($v === null || $v === '') return [];
  if (is_numeric($v)) return [(float)$v];
  preg_match_all('/\d[\d.,]*/', (string)$v, $m); $o = [];
  foreach ($m[0] as $t) {
    $t = rtrim($t, '.,');
    if ($miles && preg_match('/^\d{1,3}([.,]\d{3})+$/', $t)) $t = str_replace(['.', ','], '', $t);
    else { $t = str_replace(',', '.', $t); if (substr_count($t, '.') > 1) $t = str_replace('.', '', $t); }
    if (is_numeric($t)) $o[] = (float)$t;
  }
  return $o;
}
function total($v, $miles) { $a = nums($v, $miles); return $a ? array_sum($a) : null; }
function media($v) { $a = nums($v, false); return $a ? array_sum($a) / count($a) : null; }
function horas($v) {
  if (is_string($v) && preg_match('/(\d+)\s*h\D*(\d+)?/i', $v, $m)) return $m[1] + (($m[2] ?? 0) / 60);
  $x = total($v, false); if ($x === null) return null;
  if ($x > 2000) return $x / 3600;   // segundos
  if ($x > 24) return $x / 60;       // minutos
  return $x;                         // horas
}
$h = [];
$steps = total($in['pasos'] ?? $in['steps'] ?? null, true);
if ($steps !== null && $steps >= 0 && $steps < 200000) $h['steps'] = round($steps);
$en = total($in['energia'] ?? $in['energy'] ?? null, true);
if ($en !== null && preg_match('/kj/i', json_encode($in['energia'] ?? $in['energy'] ?? ''))) $en = $en / 4.184;
if ($en !== null && $en >= 0 && $en < 20000) $h['energy'] = round($en);
$ex = total($in['ejercicio'] ?? $in['exercise'] ?? null, false);
if ($ex !== null && $ex >= 0 && $ex < 1440) $h['exercise'] = round($ex);
$rhr = media($in['fc_reposo'] ?? $in['rhr'] ?? null);
if ($rhr !== null && $rhr > 25 && $rhr < 150) $h['rhr'] = round($rhr, 1);
$hrv = media($in['vfc'] ?? $in['hrv'] ?? null);
if ($hrv !== null && $hrv > 3 && $hrv < 400) $h['hrv'] = round($hrv, 1);
$sl = horas($in['sueno'] ?? $in['sueño'] ?? $in['sleep'] ?? null);
if ($sl !== null && $sl > 0 && $sl < 24) $h['sleep'] = round($sl, 2);

$w = num($in['weight'] ?? null);
if ($w !== null && ($w < 20 || $w > 400)) $w = null;
if ($w === null && !$h) { http_response_code(400); exit('Nothing to save: no valid weight or health data'); }
$fat = num($in['fat'] ?? null); if ($fat !== null && $fat <= 1) $fat = round($fat * 100, 1);
$lean = num($in['lean'] ?? null); $bmi = num($in['bmi'] ?? null);
$date = preg_match('/^\d{4}-\d{2}-\d{2}/', (string)($in['date'] ?? ''), $m) ? substr($m[0], 0, 10) : date('Y-m-d');
$f = ['date' => ['stringValue' => $date], 'day' => ['stringValue' => date('Y-m-d')], 't' => ['integerValue' => (string)round(microtime(true) * 1000)]];
if ($w !== null) $f['weight'] = ['doubleValue' => round($w, 2)];
foreach ($h as $k => $v) $f[$k] = ['doubleValue' => (float)$v];
if ($fat !== null && $fat > 0 && $fat < 80) $f['fat'] = ['doubleValue' => round($fat, 1)];
if ($lean !== null && $lean > 10 && $lean < 300) $f['lean'] = ['doubleValue' => round($lean, 2)];
if ($bmi !== null && $bmi > 10 && $bmi < 80) $f['bmi'] = ['doubleValue' => round($bmi, 1)];
$url = 'https://firestore.googleapis.com/v1/projects/' . PROYECTO . '/databases/(default)/documents/scaleInbox/' . $token . '/items?key=' . API_KEY;
$ch = curl_init($url);
curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 20,
  CURLOPT_HTTPHEADER => ['Content-Type: application/json'], CURLOPT_POSTFIELDS => json_encode(['fields' => $f])]);
$res = curl_exec($ch); $code = curl_getinfo($ch, CURLINFO_HTTP_CODE); curl_close($ch);
if ($code === 200) {
  $p = [];
  if ($w !== null) $p[] = round($w, 1) . ' kg' . ($fat !== null ? ' · ' . round($fat, 1) . ' %' : '') . ' (' . $date . ')';
  $nombres = ['sleep' => 'h sueño', 'rhr' => 'lpm reposo', 'hrv' => 'ms VFC', 'steps' => 'pasos', 'energy' => 'kcal', 'exercise' => 'min ejercicio'];
  foreach ($nombres as $k => $n) if (isset($h[$k])) $p[] = $h[$k] . ' ' . $n;
  echo 'OK · ' . implode(' · ', $p);
  // Diagnóstico: qué campos llegaron vacíos o no se pudieron leer, con lo recibido.
  $campos = ['energia' => 'energy', 'ejercicio' => 'exercise', 'fc_reposo' => 'rhr', 'vfc' => 'hrv', 'sueno' => 'sleep', 'pasos' => 'steps'];
  $mal = [];
  foreach ($campos as $c => $k) {
    if (isset($h[$k])) continue;
    $raw = $in[$c] ?? null;
    $txt = $raw === null ? 'no llegó' : (is_string($raw) ? $raw : json_encode($raw, JSON_UNESCAPED_UNICODE));
    if ($txt === '') $txt = 'vacío';
    $mal[] = $c . ' = ' . mb_substr(str_replace(["\r", "\n"], ' | ', $txt), 0, 60);
  }
  if ($mal) echo "\nSin guardar: " . implode(' ; ', $mal);
}
elseif ($code === 403) { http_response_code(403); echo 'Token not recognised. Generate it again in Settings.'; }
else { http_response_code(502); echo 'Could not save (' . $code . ')'; }
