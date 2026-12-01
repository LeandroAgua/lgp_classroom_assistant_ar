package pt.isec.contexto

import android.webkit.JavascriptInterface
import android.webkit.WebView
import org.json.JSONObject

/**
 * Exportar a sessão, exposto ao JavaScript como `ContextoExportar`.
 *
 * O WebView ignora os downloads feitos com `<a download>` sobre um blob: na
 * app, o botão «Exportar» não fazia nada. Esta ponte recebe o texto e pede à
 * atividade que abra o «Guardar como» do Android (Storage Access Framework),
 * onde o aluno escolhe a pasta — Transferências, Drive, etc. Não precisa de
 * permissões de armazenamento.
 */
class ExportarBridge(
    private val webView: WebView,
    private val pedirGravacao: (nome: String, conteudo: String) -> Unit
) {
    @JavascriptInterface
    fun disponivel(): Boolean = true

    @JavascriptInterface
    fun guardar(nome: String, conteudo: String) {
        webView.post { pedirGravacao(nome, conteudo) }
    }

    /** Diz ao JavaScript como acabou: "ok", "cancelado" ou "erro". */
    fun resultado(estado: String) {
        val js = "window.__contextoExportar && window.__contextoExportar(${JSONObject.quote(estado)});"
        webView.post { webView.evaluateJavascript(js, null) }
    }
}
