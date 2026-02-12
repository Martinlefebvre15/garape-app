<?php
// Autoriser ton front Firebase à accéder à ce script
header("Access-Control-Allow-Origin: *");
header("Access-Control-Allow-Methods: GET, OPTIONS");
header("Access-Control-Allow-Headers: Content-Type, Authorization");
header("Content-Type: text/plain; charset=utf-8");

// Gérer la requête de préflight (OPTIONS) pour CORS
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

$dir = __DIR__ . '/imexso';

if (!is_dir($dir)) {
    http_response_code(500);
    echo "Dossier imexso introuvable.";
    exit;
}

$files = array_diff(scandir($dir), ['.', '..']);
$csvFiles = [];

foreach ($files as $file) {
    $path = $dir . '/' . $file;
    if (is_file($path) && strtolower(pathinfo($file, PATHINFO_EXTENSION)) === 'csv') {
        $csvFiles[] = [
            "name" => $file,
            "path" => $path,
            "mtime" => filemtime($path)
        ];
    }
}

if (empty($csvFiles)) {
    http_response_code(404);
    echo "Aucun fichier CSV trouvé.";
    exit;
}

// Trier du plus récent au plus ancien
usort($csvFiles, function ($a, $b) {
    return $b['mtime'] <=> $a['mtime'];
});

$latest = $csvFiles[0];

// Envoyer le contenu brut du CSV
readfile($latest['path']);
