<?php
// Recibe el peso y la composición desde un Atajo de iPhone (Apple Health) y los deja en la bandeja de la persona.
// No usa credenciales: Firestore solo acepta la escritura si el token personal existe (reglas: scaleInbox).
header('Content-Type: text/plain; charset=utf-8');
const PROYECTO = 'quantum-gym-1a86a';
const API_KEY = 'AIzaSyDvzrPlV5Qlz2oho4b_mT-7PwvNBEfBUwM';
if ($_SERVER['REQUEST_METHOD'] !== 'POST') { http_response_code(405); exit('Use POST'); }
$raw = file_get_contents('php://input');
$in = json_decode($raw, true);
if (!is_array($in)) $in = $_POST;
$token = preg_replace('/[^A-Za-z0-9]/', '', (string)($in['token'] ?? ''));
if (strlen($token) !== 32) { http_response_code(400); exit('Invalid token'); }
function num($v) { if ($v === null || $v === '') return null; if (is_numeric($v)) return (float)$v; $v = str_replace(',', '.', (string)$v); return preg_match('/-?\d+(\.\d+)?/', $v, $m) ? (float)$m[0] : null; }
$w = num($in['weight'] ?? null);
if ($w === null || $w < 20 || $w > 400) { http_response_code(400); exit('Missing or invalid weight'); }
$fat = num($in['fat'] ?? null); if ($fat !== null && $fat <= 1) $fat = round($fat * 100, 1);
$lean = num($in['lean'] ?? null); $bmi = num($in['bmi'] ?? null);
$date = preg_match('/^\d{4}-\d{2}-\d{2}/', (string)($in['date'] ?? ''), $m) ? substr($m[0], 0, 10) : date('Y-m-d');
$f = ['date' => ['stringValue' => $date], 'weight' => ['doubleValue' => round($w, 2)], 't' => ['integerValue' => (string)round(microtime(true) * 1000)]];
if ($fat !== null && $fat > 0 && $fat < 80) $f['fat'] = ['doubleValue' => round($fat, 1)];
if ($lean !== null && $lean > 10 && $lean < 300) $f['lean'] = ['doubleValue' => round($lean, 2)];
if ($bmi !== null && $bmi > 10 && $bmi < 80) $f['bmi'] = ['doubleValue' => round($bmi, 1)];
$url = 'https://firestore.googleapis.com/v1/projects/' . PROYECTO . '/databases/(default)/documents/scaleInbox/' . $token . '/items?key=' . API_KEY;
$ch = curl_init($url);
curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 20,
  CURLOPT_HTTPHEADER => ['Content-Type: application/json'], CURLOPT_POSTFIELDS => json_encode(['fields' => $f])]);
$res = curl_exec($ch); $code = curl_getinfo($ch, CURLINFO_HTTP_CODE); curl_close($ch);
if ($code === 200) { echo 'OK · ' . round($w, 1) . ' kg' . ($fat !== null ? ' · ' . round($fat, 1) . ' %' : '') . ' · ' . $date; }
elseif ($code === 403) { http_response_code(403); echo 'Token not recognised. Generate it again in Settings.'; }
else { http_response_code(502); echo 'Could not save (' . $code . ')'; }
