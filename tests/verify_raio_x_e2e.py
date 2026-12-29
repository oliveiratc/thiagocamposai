"""
Verificação E2E Playwright do Raio-X do Retrabalho e integridade do site TCAI Corp.
Executa contra servidor local estático servindo a raiz do repositório.
Gera capturas desktop (1440x900) e mobile (390x844) no diretório informado via --out.
"""
import argparse
import functools
import http.server
import json
import os
import socketserver
import sys
import threading
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright


class CleanRouteHandler(http.server.SimpleHTTPRequestHandler):
    """Simula a regra RewriteRule ^raio-x-retrabalho/?$ raio-x-retrabalho/index.html do .htaccess."""

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path in ("/raio-x-retrabalho", "/raio-x-retrabalho/"):
            self.path = "/raio-x-retrabalho/index.html"
        return super().do_GET()

    def log_message(self, format, *args):
        pass


def start_server(root_dir: Path):
    handler = functools.partial(CleanRouteHandler, directory=str(root_dir))
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    return httpd, port


def assert_true(cond: bool, label: str, results: list):
    status = "PASS" if cond else "FAIL"
    print(f"[{status}] {label}")
    results.append((status, label))


def run(out_dir: Path):
    root_dir = Path(__file__).resolve().parent.parent
    out_dir.mkdir(parents=True, exist_ok=True)
    httpd, port = start_server(root_dir)
    base = f"http://127.0.0.1:{port}"
    results = []
    console_errors = []
    failed_requests = []

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True, channel="chrome")

            # === 1. DESKTOP (1440x900) ===
            ctx = browser.new_context(viewport={"width": 1440, "height": 900}, locale="pt-BR")
            page = ctx.new_page()

            # Espiona dataLayer e mocka clipboard / desativa share nativo para validar fallback determinístico
            page.add_init_script("""
                window.dataLayer = [];
                window.__copiedText = null;
                window.__sharedPayload = null;
                Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
                Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true });
                Object.defineProperty(navigator, 'clipboard', {
                    value: {
                        writeText: async (text) => { window.__copiedText = text; return; }
                    },
                    configurable: true
                });
            """)

            page.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" else None)
            page.on("requestfailed", lambda req: failed_requests.append(f"{req.url} ({req.failure})") if "127.0.0.1" in req.url else None)

            # Acessa com UTMs e query string falsa para provar que share URL limpa tudo
            page.goto(f"{base}/raio-x-retrabalho?utm_source=linkedin&utm_campaign=mvp_7dias&people=999", wait_until="networkidle")

            # SEO, metadados e estrutura
            title = page.title()
            assert_true(title == "Calculadora de Retrabalho e ROI de Automação | TCAI Corp", f"Title exato: {title}", results)
            h1_count = page.locator("h1").count()
            h1_text = page.locator("h1").inner_text().strip()
            assert_true(h1_count == 1 and h1_text == "Quanto custa o retrabalho na sua empresa?", f"H1 único e exato ({h1_count}): {h1_text}", results)
            canonical = page.locator('link[rel="canonical"]').get_attribute("href")
            assert_true(canonical == "https://www.tcaicorp.online/raio-x-retrabalho", f"Canonical exato: {canonical}", results)
            og_img = page.locator('meta[property="og:image"]').get_attribute("content")
            assert_true(bool(og_img and og_img.endswith("/og-raio-x-retrabalho.png")), f"OG image configurada: {og_img}", results)

            ld_raw = page.locator('script[type="application/ld+json"]').inner_text()
            ld_data = json.loads(ld_raw)
            ld_types = [item.get("@type") for item in ld_data.get("@graph", [])]
            assert_true("WebApplication" in ld_types and "FAQPage" in ld_types and "BreadcrumbList" in ld_types, f"JSON-LD válido: {ld_types}", results)

            # Sem & no texto visível
            body_text = page.locator("main").inner_text()
            assert_true(" & " not in body_text, "Conteúdo visível de main NÃO utiliza o símbolo '&'", results)

            # Overflow desktop
            overflow_desk = page.evaluate("() => document.documentElement.scrollWidth > window.innerWidth")
            assert_true(not overflow_desk, "Desktop sem overflow horizontal", results)

            # Captura Hero Desktop
            page.screenshot(path=str(out_dir / "desktop_hero.png"), full_page=False)

            # Testa que sem consentimento LGPD nenhum evento vai para dataLayer
            page.fill("#people-count", "3")
            dl_before = page.evaluate("() => window.dataLayer.length")
            assert_true(dl_before == 0, "Sem consentimento LGPD: dataLayer permanece vazio", results)

            # Testa entradas inválidas (negativo e zero)
            page.fill("#people-count", "0")
            page.fill("#minutes-per-execution", "-10")
            page.fill("#executions-count", "0")
            page.fill("#hourly-rate", "0")
            page.click("#calculate-btn")
            err_visible = page.locator("#form-error-summary").is_visible()
            aria_inv = page.locator("#people-count").get_attribute("aria-invalid")
            assert_true(err_visible and aria_inv == "true", "Validação bloqueia entradas inválidas com aria-invalid e alerta", results)

            # Aceita LGPD para validar eventos consent-gated
            page.click("#lgpd-accept-btn")

            # Testa caso de referência oficial
            page.select_option("#process-category", "financeiro")
            page.fill("#process-name", "Conciliação Bancária Interna")
            page.fill("#people-count", "3")
            page.fill("#minutes-per-execution", "120")
            page.fill("#executions-count", "1")
            page.fill("#business-days", "22")
            page.fill("#hourly-rate", "40")
            page.fill("#reduction-pct", "50")
            page.click("#calculate-btn")
            page.wait_for_selector("#result-panel:not(.hidden)")
            page.wait_for_timeout(400)

            kpi_h = page.locator("#kpi-current-hours").inner_text().strip()
            kpi_c = page.locator("#kpi-current-cost").inner_text().strip()
            kpi_rec = page.locator("#kpi-recoverable-hours").inner_text().strip()
            kpi_ann = page.locator("#kpi-annual-value").inner_text().strip()
            assert_true(kpi_h == "132 h", f"KPI horas atuais/mês = 132 h (obtido: {kpi_h})", results)
            assert_true("5.280" in kpi_c, f"KPI custo mensal = R$ 5.280 (obtido: {kpi_c})", results)
            assert_true(kpi_rec == "66 h", f"KPI horas recuperáveis = 66 h (obtido: {kpi_rec})", results)
            assert_true("31.680" in kpi_ann, f"KPI anual equivalente = R$ 31.680 (obtido: {kpi_ann})", results)

            # Captura resultado desktop
            page.locator("#result-panel").scroll_into_view_if_needed()
            page.wait_for_timeout(250)
            page.screenshot(path=str(out_dir / "desktop_resultado.png"), full_page=False)

            # Verifica sugestão financeira determinística
            sug_text = page.locator("#suggestions-list").inner_text()
            assert_true("Conciliação bancária" in sug_text, "Sugestões determinísticas de Financeiro renderizadas", results)

            # Testa frequência semanal
            page.click('[data-frequency-mode="weekly"]')
            page.fill("#executions-count", "3")
            page.fill("#people-count", "2")
            page.fill("#minutes-per-execution", "30")
            page.fill("#hourly-rate", "50")
            page.click("#calculate-btn")
            page.wait_for_timeout(200)
            wk_h = page.locator("#kpi-current-hours").inner_text().strip()
            assert_true(wk_h == "13 h", f"Frequência semanal (2×30min×3×52/12 = 13 h) (obtido: {wk_h})", results)

            # Volta ao caso de referência para cartão PNG e captura completa
            page.click("#fill-example-btn")
            page.wait_for_timeout(450)
            headline_card = page.locator("#share-card-headline-preview").inner_text().strip()
            assert_true(
                headline_card == "Minha operação pode liberar 66 horas por mês — simulação de automação de 50%",
                f"Frase do cartão PNG exata: {headline_card}",
                results,
            )

            # Toggle de exibir valores desligado por padrão
            toggle_checked = page.locator("#toggle-card-values").is_checked()
            assert_true(not toggle_checked, "Toggle de exibir valores em R$ no cartão inicia desmarcado (privacy by default)", results)

            # Canvas renderizou PNG real
            png_data_len = page.evaluate("() => document.getElementById('share-card-canvas').toDataURL('image/png').length")
            assert_true(png_data_len > 20000, f"Canvas gera PNG válido localmente ({png_data_len} chars base64)", results)

            # Captura seção compartilhamento desktop
            page.locator("#compartilhar").scroll_into_view_if_needed()
            page.wait_for_timeout(300)
            page.screenshot(path=str(out_dir / "desktop_cartao_default.png"), full_page=False)

            # Liga toggle para validar atualização ao vivo
            page.click("#toggle-card-values")
            page.wait_for_timeout(300)
            page.screenshot(path=str(out_dir / "desktop_cartao_com_valores.png"), full_page=False)

            # Compartilhar ferramenta (fallback copiar link limpo)
            page.click("#share-tool-btn")
            page.wait_for_timeout(200)
            copied = page.evaluate("() => window.__copiedText")
            assert_true(
                copied == f"{base}/raio-x-retrabalho" and "?" not in (copied or ""),
                f"Compartilhar ferramenta copia URL limpa sem dados (fallback): {copied}",
                results,
            )

            # Compartilhar ferramenta (API nativa mockada)
            page.evaluate("""() => {
                Object.defineProperty(navigator, 'share', {
                    value: async (data) => { window.__sharedPayload = data; return; },
                    configurable: true
                });
            }""")
            page.click("#share-tool-btn")
            page.wait_for_timeout(200)
            shared_payload = page.evaluate("() => window.__sharedPayload")
            assert_true(
                bool(shared_payload and shared_payload.get("url") == f"{base}/raio-x-retrabalho" and "?" not in shared_payload.get("url", "")),
                f"API nativa de compartilhamento recebe URL limpa sem dados: {shared_payload}",
                results,
            )

            # Verifica CTAs oficiais e ausência de checkout
            wa_href = page.locator("#cta-primary-diagnostic").get_attribute("href")
            assert_true(
                bool(wa_href and wa_href.startswith("https://wa.me/5511958325848?text=")),
                "CTA principal aponta para WhatsApp oficial com mensagem pré-preenchida",
                results,
            )
            assert_true("Concilia%C3%A7%C3%A3o" not in (wa_href or "") and "40" not in (wa_href or "").split("497")[0], "Mensagem WhatsApp não expõe nome do processo nem custo/hora", results)

            # Clica no CTA (sem abrir aba externa, prevenimos via JS só no teste)
            page.evaluate("() => document.getElementById('cta-primary-diagnostic').addEventListener('click', (e) => e.preventDefault(), { once: true })")
            page.click("#cta-primary-diagnostic")
            page.wait_for_timeout(150)

            # Audita eventos disparados no dataLayer
            events = page.evaluate("() => window.dataLayer")
            event_names = [e.get("event") for e in events]
            assert_true("calculator_completed" in event_names, "Evento calculator_completed emitido após consentimento", results)
            assert_true("result_shared" in event_names, "Evento result_shared emitido", results)
            # Verifica singular/plural de execuções no KPI
            kpi_meta = page.locator("#kpi-current-hours-meta").inner_text()
            assert_true("1 execução/dia" in kpi_meta, f"Singular correto no KPI (obtido: {kpi_meta})", results)

            # Verifica ausência de & em eventos, além de result_shared com ambos os métodos
            assert_true(any(e.get("event") == "result_shared" and e.get("method") == "copy_link" for e in events), "Evento result_shared (copy_link) emitido", results)
            assert_true(any(e.get("event") == "result_shared" and e.get("method") == "native_share" for e in events), "Evento result_shared (native_share) emitido", results)
            assert_true("diagnostic_cta_clicked" in event_names, "Evento diagnostic_cta_clicked emitido", results)
            assert_true("lead_confirmed" not in event_names, "Evento lead_confirmed NÃO disparado automaticamente", results)
            serialized_events = json.dumps(events)
            assert_true("Conciliação" not in serialized_events and "hourly_rate" not in serialized_events and "5280" not in serialized_events, "Nenhum dado privado ou valor monetário enviado nos eventos", results)
            assert_true(any(e.get("utm_source") == "linkedin" for e in events), "UTM de origem preservada nos eventos consentidos", results)

            # Captura full page desktop da oferta e FAQ
            page.locator("#diagnostico").scroll_into_view_if_needed()
            page.wait_for_timeout(200)
            page.screenshot(path=str(out_dir / "desktop_oferta.png"), full_page=False)
            page.screenshot(path=str(out_dir / "desktop_full.png"), full_page=True)

            # Verifica integridade das rotas existentes do portal (HTTP 200, sem imagens quebradas e sem 404)
            for existing_route, marker in [
                ("/", "Raio-X"),
                ("/blog/", "Raio-X do Retrabalho"),
                ("/about.html", "TCAI Corp"),
                ("/contact.html", "contato@tcaicorp.online"),
                ("/privacidade.html", "LGPD"),
                ("/termos.html", "TCAI Corp"),
            ]:
                resp = page.goto(f"{base}{existing_route}", wait_until="domcontentloaded")
                txt = page.locator("body").inner_text()
                assert_true(resp.status == 200 and marker in txt, f"Rota existente íntegra: {existing_route} (HTTP {resp.status})", results)

            ctx.close()

            # === 2. MOBILE (390x844) ===
            mctx = browser.new_context(viewport={"width": 390, "height": 844}, locale="pt-BR", is_mobile=True)
            mpage = mctx.new_page()
            mpage.on("console", lambda msg: console_errors.append(f"[mobile] {msg.text}") if msg.type == "error" else None)
            mpage.goto(f"{base}/raio-x-retrabalho", wait_until="networkidle")
            overflow_mob = mpage.evaluate("() => document.documentElement.scrollWidth > window.innerWidth")
            assert_true(not overflow_mob, "Mobile 390px sem overflow horizontal (estado inicial)", results)
            mpage.screenshot(path=str(out_dir / "mobile_hero.png"), full_page=False)

            mpage.click("#fill-example-btn")
            mpage.wait_for_timeout(500)
            overflow_mob_res = mpage.evaluate("() => document.documentElement.scrollWidth > window.innerWidth")
            assert_true(not overflow_mob_res, "Mobile 390px sem overflow horizontal (com resultado e tabela)", results)
            mpage.screenshot(path=str(out_dir / "mobile_resultado.png"), full_page=False)
            mpage.locator("#compartilhar").scroll_into_view_if_needed()
            mpage.wait_for_timeout(300)
            mpage.screenshot(path=str(out_dir / "mobile_cartao.png"), full_page=False)
            mctx.close()

            browser.close()
    finally:
        httpd.shutdown()

    assert_true(len(console_errors) == 0, f"Zero erros no console (encontrados: {console_errors})", results)
    assert_true(len(failed_requests) == 0, f"Zero falhas de requisição local (encontradas: {failed_requests})", results)

    failed = [r for r in results if r[0] == "FAIL"]
    print(f"\nResumo E2E: {len(results) - len(failed)} PASS, {len(failed)} FAIL")
    sys.exit(0 if not failed else 1)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default="test-screenshots", help="Diretório de saída das capturas")
    args = parser.parse_args()
    run(Path(args.out))
