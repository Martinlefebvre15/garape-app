<?php
// mc_fetch.php
//
// 1) Appelle directement GET https://api.mcautomobiles.com/vehicules?format=json
// 2) Filtre les véhicules sans photos
// 3) Retourne le JSON filtré

header("Access-Control-Allow-Origin: *");
header("Access-Control-Allow-Methods: GET, OPTIONS");
header("Access-Control-Allow-Headers: Content-Type, Authorization");
header("Content-Type: application/json; charset=utf-8");

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

$vehiclesUrl = "https://api.mcautomobiles.com/vehicules?format=json";

// ====== Requête cURL vers l'API MC ======
$ch = curl_init($vehiclesUrl);
curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
curl_setopt($ch, CURLOPT_TIMEOUT, 30);
curl_setopt($ch, CURLOPT_FOLLOWLOCATION, true);
curl_setopt($ch, CURLOPT_HTTPHEADER, [
    "Accept: application/json"
]);

// ⚠️ Pour éviter certains problèmes SSL sur hébergeurs gratuits
curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, false);
curl_setopt($ch, CURLOPT_SSL_VERIFYHOST, false);

$response = curl_exec($ch);
$httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
$error    = curl_error($ch);
curl_close($ch);

// Si l'appel à l'API échoue ou renvoie un code d'erreur
if ($response === false || $httpCode >= 400) {
    http_response_code(500);
    echo json_encode([
        "step"      => "vehicules",
        "error"     => "Erreur API MC",
        "http_code" => $httpCode,
        "curl_error"=> $error,
        "raw"       => $response
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

// ====== Décodage du JSON ======
$data = json_decode($response, true);

// Si le JSON n'est pas un tableau (format inattendu), on renvoie brut
if (!is_array($data)) {
    echo $response;
    exit;
}

// ====== Filtrer les véhicules sans photos ======
$filtered = array_values(array_filter($data, function ($veh) {
    return isset($veh["photos"])
        && is_array($veh["photos"])
        && count($veh["photos"]) > 0;
}));

// ====== Sortie finale ======
echo json_encode($filtered, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
