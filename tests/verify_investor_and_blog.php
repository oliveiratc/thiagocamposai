<?php
/**
 * Script de Verificação Automatizada — Portal TCAI Corp (Enterprise Clean + Blog + Raio-X do Retrabalho)
 * Audita consistência de marca, links institucionais, SEO/OG, JSON-LD, manifesto PWA e ausência de ativos legados.
 */

declare(strict_types=1);

$rootDir = dirname(__DIR__);
$errors = [];
$passed = 0;

function assertCheck(bool $condition, string $label, array &$errors, int &$passed): void {
    if ($condition) {
        $passed++;
        echo "[PASS] {$label}\n";
    } else {
        $errors[] = $label;
        echo "[FAIL] {$label}\n";
    }
}

$activePages = [
    'index.html',
    'about.html',
    'contact.html',
    'privacidade.html',
    'termos.html',
    'blog/index.html',
    'raio-x-retrabalho/index.html',
];

$legacyAssets = ['logo-tc-vibrante.png', 'logo-tc-darkbg.png', 'logo-tc-transparente.png', 'logo-tc.jpg'];

echo "=== Verificando Consistência de Marca, SEO e Links nas Páginas Ativas ===\n";
foreach ($activePages as $rel) {
    $html = (string)@file_get_contents($rootDir . '/' . $rel);
    assertCheck($html !== '', "Leitura de {$rel}", $errors, $passed);
    if ($html === '') continue;

    // 1. Sem ativos legados (404 em produção)
    $hasLegacy = false;
    foreach ($legacyAssets as $legacy) {
        if (stripos($html, $legacy) !== false) {
            $hasLegacy = true;
            break;
        }
    }
    assertCheck(!$hasLegacy, "{$rel} não referencia logos/OG legados", $errors, $passed);

    // 2. Sem links para terms.html (canônico é termos.html)
    assertCheck(stripos($html, 'terms.html') === false, "{$rel} não referencia terms.html (usa termos.html)", $errors, $passed);

    // 3. Sem src="" vazio
    assertCheck(!preg_match('/<img\b[^>]*\bsrc=""/i', $html), "{$rel} não possui <img src=\"\"> vazio", $errors, $passed);

    // 4. Redirect do domínio legado + OG + Twitter Card + manifest + favicon-96x96
    assertCheck(stripos($html, 'thiagocampos.ai') !== false, "{$rel} contém redirect do domínio legado thiagocampos.ai", $errors, $passed);
    assertCheck(stripos($html, 'property="og:image"') !== false, "{$rel} possui og:image", $errors, $passed);
    assertCheck(stripos($html, 'name="twitter:image"') !== false, "{$rel} possui twitter:image", $errors, $passed);
    assertCheck(stripos($html, 'site.webmanifest') !== false, "{$rel} referencia site.webmanifest", $errors, $passed);
    assertCheck(stripos($html, 'favicon-96x96.png') !== false, "{$rel} referencia favicon-96x96.png", $errors, $passed);

    // 5. Exatamente um H1
    $h1Count = preg_match_all('/<h1\b[^>]*>/i', $html);
    assertCheck($h1Count === 1, "{$rel} possui exatamente 1 tag <h1> (encontradas: {$h1Count})", $errors, $passed);

    // 6. Sem "&" no texto visível (excluindo scripts/styles/tags)
    $noScript = (string)preg_replace('/<script\b[^>]*>.*?<\/script>/is', '', $html);
    $noStyle = (string)preg_replace('/<style\b[^>]*>.*?<\/style>/is', '', $noScript);
    $textOnly = strip_tags($noStyle);
    assertCheck(
        strpos($textOnly, ' & ') === false && strpos($textOnly, '&amp;') === false,
        "{$rel} não utiliza o símbolo \"&\" no texto visível",
        $errors,
        $passed
    );

    // 7. Validação sintática de todos os blocos JSON-LD
    preg_match_all('/<script\s+type="application\/ld\+json"[^>]*>(.*?)<\/script>/is', $html, $matches);
    foreach ($matches[1] as $idx => $jsonRaw) {
        json_decode(trim($jsonRaw), true);
        assertCheck(json_last_error() === JSON_ERROR_NONE, "{$rel} JSON-LD bloco {$idx} válido", $errors, $passed);
    }
}

echo "\n=== Verificando Homepage Enterprise Clean e Integrações ===\n";
$indexHtml = (string)file_get_contents($rootDir . '/index.html');
assertCheck(stripos($indexHtml, 'href="about.html"') !== false, 'index.html linka about.html', $errors, $passed);
assertCheck(stripos($indexHtml, 'href="contact.html"') !== false, 'index.html linka contact.html', $errors, $passed);
assertCheck(stripos($indexHtml, 'href="termos.html"') !== false, 'index.html linka termos.html', $errors, $passed);
assertCheck(stripos($indexHtml, 'href="privacidade.html"') !== false, 'index.html linka privacidade.html', $errors, $passed);
assertCheck(stripos($indexHtml, 'href="raio-x-retrabalho"') !== false, 'index.html linka raio-x-retrabalho', $errors, $passed);
assertCheck(stripos($indexHtml, 'Avenida Paulista') === false, 'index.html não contém rua divergente/placeholder Avenida Paulista', $errors, $passed);
assertCheck(file_exists($rootDir . '/site.webmanifest'), 'site.webmanifest existe na raiz', $errors, $passed);
assertCheck(file_exists($rootDir . '/logo-tcai-corp.png') && file_exists($rootDir . '/logo-tcai-corp-dark.png') && file_exists($rootDir . '/og-tcai-corp.jpg'), 'Novos ativos oficiais TC AI CORP existem na raiz', $errors, $passed);

echo "\n=== Verificando Portal /blog/ e Catálogo posts.json ===\n";
$blogIndex = (string)file_get_contents($rootDir . '/blog/index.html');
assertCheck(stripos($blogIndex, '"@type": "Blog"') !== false, 'Schema.org Blog em blog/index.html', $errors, $passed);
$postsJsonRaw = (string)file_get_contents($rootDir . '/blog/posts.json');
$postsData = json_decode($postsJsonRaw, true);
$postsList = isset($postsData['posts']) ? $postsData['posts'] : (is_array($postsData) ? $postsData : []);
assertCheck(count($postsList) >= 6, 'blog/posts.json válido com pelo menos 6 artigos iniciais', $errors, $passed);

foreach ($postsList as $post) {
    $filePath = $rootDir . '/blog/' . $post['slug'] . '.html';
    $exists = file_exists($filePath);
    assertCheck($exists, "Artigo físico existe: blog/{$post['slug']}.html", $errors, $passed);
    if ($exists) {
        $artHtml = (string)file_get_contents($filePath);
        assertCheck(stripos($artHtml, '"@type": "BlogPosting"') !== false, "Schema.org BlogPosting em {$post['slug']}.html", $errors, $passed);
        assertCheck(stripos($artHtml, ' & ') === false && stripos($artHtml, ' &amp; ') === false, "Sem '&' em {$post['slug']}.html", $errors, $passed);
    }
}

echo "\n=== Verificando .htaccess, Sitemap, llms.txt e llms-full.txt ===\n";
$htaccess = (string)file_get_contents($rootDir . '/.htaccess');
assertCheck(stripos($htaccess, 'tcaicorp\\.online$') !== false, '.htaccess inclui regra 301 apex -> www', $errors, $passed);
assertCheck(stripos($htaccess, '^terms(?:\\.html)?/?$') !== false && stripos($htaccess, '/termos.html [R=301,L]') !== false, '.htaccess redireciona 301 /terms e /terms.html -> /termos.html', $errors, $passed);
assertCheck(stripos($htaccess, '^termos/?$') !== false, '.htaccess suporta alias /termos', $errors, $passed);
assertCheck(stripos($htaccess, '^raio-x-retrabalho/?$') !== false, '.htaccess suporta alias /raio-x-retrabalho', $errors, $passed);

$sitemap = (string)file_get_contents($rootDir . '/sitemap.xml');
assertCheck(stripos($sitemap, 'https://www.tcaicorp.online/raio-x-retrabalho') !== false, 'sitemap.xml inclui /raio-x-retrabalho', $errors, $passed);
assertCheck(stripos($sitemap, 'https://www.tcaicorp.online/termos.html') !== false, 'sitemap.xml inclui /termos.html', $errors, $passed);
assertCheck(stripos($sitemap, 'https://www.tcaicorp.online/terms.html') === false, 'sitemap.xml não duplica /terms.html', $errors, $passed);

$llmsTxt = (string)file_get_contents($rootDir . '/llms.txt');
assertCheck(stripos($llmsTxt, 'https://www.tcaicorp.online/raio-x-retrabalho') !== false, 'llms.txt inclui /raio-x-retrabalho', $errors, $passed);
assertCheck(stripos($llmsTxt, 'terms.html') === false && stripos($llmsTxt, 'termos.html') !== false, 'llms.txt aponta para termos.html', $errors, $passed);

$llmsFull = (string)file_get_contents($rootDir . '/llms-full.txt');
assertCheck(stripos($llmsFull, 'https://www.tcaicorp.online/raio-x-retrabalho') !== false, 'llms-full.txt inclui /raio-x-retrabalho', $errors, $passed);

echo "\nResumo: {$passed} verificações aprovadas, " . count($errors) . " falhas.\n";
exit(count($errors) === 0 ? 0 : 1);
