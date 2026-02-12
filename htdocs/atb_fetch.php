<?php
// atb_fetch.php
//
// Ce script tourne sur ton serveur InfinityFree.
// Il va chercher le flux XML ATB à l'URL fournie et renvoie le XML brut.
//
// Tu pourras l'appeler depuis ton JS avec : fetch("/atb_fetch.php")
// comme il est sur le même domaine, pas de CORS problème.

header("Access-Control-Allow-Origin: *");
header("Access-Control-Allow-Methods: GET, OPTIONS");
header("Access-Control-Allow-Headers: Content-Type, Authorization");
header("Content-Type: application/xml; charset=utf-8");

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

// URL officielle du flux ATB Auto (celle que tu m'as donnée)
$atbUrl = "https://flux.atbauto.com/v2/359487.xml";

// Initialiser cURL
$ch = curl_init($atbUrl);
curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
curl_setopt($ch, CURLOPT_FOLLOWLOCATION, true);
curl_setopt($ch, CURLOPT_TIMEOUT, 20);

// Exécuter la requête
$response = curl_exec($ch);
$httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
$error = curl_error($ch);
curl_close($ch);

// Gestion d'erreur simple
if ($response === false || $httpCode >= 400) {
    http_response_code(500);
    echo "<error>Impossible de récupérer le flux ATB (HTTP $httpCode, $error)</error>";
    exit;
}

// Retourner le XML brut tel quel
echo $response;
