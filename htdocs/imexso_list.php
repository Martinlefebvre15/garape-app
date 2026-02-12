<?php
// Autoriser l'accès depuis n'importe quel domaine (pour ton front Firebase)
header("Access-Control-Allow-Origin: *");
header("Content-Type: application/json; charset=utf-8");

// Dossier où IMEXSO dépose les fichiers (depuis la racine web)
$dir = __DIR__ . '/imexso';

if (!is_dir($dir)) {
    http_response_code(500);
    echo json_encode([
        "error" => "Le dossier imexso n'existe pas sur le serveur."
    ]);
    exit;
}

$files = array_diff(scandir($dir), ['.', '..']);

$csvFiles = [];
foreach ($files as $file) {
    $path = $dir . '/' . $file;
    if (is_file($path) && strtolower(pathinfo($file, PATHINFO_EXTENSION)) === 'csv') {
        $csvFiles[] = [
            "name" => $file,
            "url" => "https://app-garage.lovestoblog.com/imexso/" . $file,
            "mtime" => filemtime($path)
        ];
    }
}

usort($csvFiles, function ($a, $b) {
    return $b['mtime'] <=> $a['mtime']; // plus récent en premier
});

echo json_encode([
    "count" => count($csvFiles),
    "files" => $csvFiles
], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);
