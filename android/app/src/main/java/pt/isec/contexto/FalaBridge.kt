package pt.isec.contexto

import android.app.Activity
import android.os.Bundle
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.webkit.JavascriptInterface
import android.webkit.WebView
import org.json.JSONObject
import java.util.Locale

/**
 * Voz nativa do Android, exposta ao JavaScript como `ContextoFala`.
 *
 * O WebView do Android não implementa speechSynthesis: sem esta ponte, a
 * pergunta do aluno nunca era dita em voz alta dentro da app — o botão não
 * fazia nada. O lado web (tts.js) deteta `window.ContextoFala` e prefere-a.
 *
 * Usa português de Portugal quando o motor de voz o tem; se não tiver,
 * português (qualquer variante); se nem isso, recusa, para o ecrã poder
 * dizer que a voz não saiu em vez de ler a pergunta numa língua errada.
 */
class FalaBridge(private val activity: Activity, private val webView: WebView) {

    private var tts: TextToSpeech? = null
    @Volatile private var pronto = false

    init {
        tts = TextToSpeech(activity) { estado ->
            pronto = estado == TextToSpeech.SUCCESS && escolherLingua()
        }
        tts?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(id: String?) { emitir("inicio") }
            override fun onDone(id: String?) { emitir("fim") }
            @Deprecated("Deprecated in Java")
            override fun onError(id: String?) { emitir("erro") }
            override fun onError(id: String?, codigo: Int) { emitir("erro") }
        })
    }

    private fun escolherLingua(): Boolean {
        val t = tts ?: return false
        for (l in listOf(Locale("pt", "PT"), Locale("pt", "BR"), Locale("pt"))) {
            val r = t.setLanguage(l)
            if (r != TextToSpeech.LANG_MISSING_DATA && r != TextToSpeech.LANG_NOT_SUPPORTED) return true
        }
        return false
    }

    /** Há motor de voz (mesmo que ainda a arrancar). */
    @JavascriptInterface
    fun disponivel(): Boolean = tts != null

    /** Diz o texto. Devolve false se a voz em português não estiver pronta. */
    @JavascriptInterface
    fun falar(texto: String, volume: Double): Boolean {
        val t = tts ?: return false
        if (!pronto) pronto = escolherLingua()
        if (!pronto) return false
        val p = Bundle().apply {
            putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, volume.toFloat().coerceIn(0f, 1f))
        }
        return t.speak(texto, TextToSpeech.QUEUE_FLUSH, p, "pergunta-${System.currentTimeMillis()}") == TextToSpeech.SUCCESS
    }

    @JavascriptInterface
    fun parar() { tts?.stop() }

    fun libertar() {
        tts?.stop()
        tts?.shutdown()
        tts = null
    }

    private fun emitir(tipo: String) {
        val js = "window.__contextoFala && window.__contextoFala(${JSONObject.quote(tipo)});"
        webView.post { webView.evaluateJavascript(js, null) }
    }
}
