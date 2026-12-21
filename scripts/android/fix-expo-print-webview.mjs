import fs from 'node:fs';
import path from 'node:path';

// expo-print renders HTML in a WebView that is never attached to a window, and
// nothing holds the render task once render() returns. A garbage collection
// before onPageFinished frees the WebView, Android kills its renderer
// ("isolated not needed"), and printToFileAsync never settles: the PDF export
// and every PDF waiting behind it hang. A renderer crash has the same effect,
// since the task does not handle onRenderProcessGone.
//
// Keep each task reachable until it settles, settle exactly once, and turn a
// lost renderer into an error the caller sees.
const target = path.join(process.cwd(), 'node_modules/expo-print/android/src/main/java/expo/modules/print/PrintPDFRenderTask.kt');
if (!fs.existsSync(target)) process.exit(0);
let source = fs.readFileSync(target, 'utf8');
const marker = '// Held until the task settles: an unattached WebView is otherwise collectable.';
if (source.includes(marker)) process.exit(0);

function replace(before, after) {
  if (!source.includes(before)) throw new Error('expo-print PrintPDFRenderTask changed; recheck the WebView lifetime patch');
  source = source.replace(before, after);
}

replace('import android.webkit.WebView\n', 'import android.webkit.RenderProcessGoneDetail\nimport android.webkit.WebView\n');
replace('import java.io.File\n', 'import java.io.File\nimport java.util.Collections\nimport java.util.concurrent.ConcurrentHashMap\n');

replace(`  private var numberOfPages = 0
`, `  private var numberOfPages = 0
  private var layoutStarted = false
  private var settled = false

  private companion object {
    ${marker}
    val active: MutableSet<PrintPDFRenderTask> = Collections.newSetFromMap(ConcurrentHashMap())
  }

  /** Reports the outcome once and releases the task. */
  private fun settle(report: () -> Unit) {
    if (settled) return
    settled = true
    active.remove(this)
    report()
  }
`);

replace(`    this.callbacks = callbacks
    this.fileDescriptor = fileDescriptor
`, `    this.callbacks = callbacks
    this.fileDescriptor = fileDescriptor
    active.add(this)
`);

replace(`    override fun onPageFinished(view: WebView, url: String) {
      document = view.createPrintDocumentAdapter("Document")`, `    override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
      // The WebView cannot be used again; report the failure instead of waiting forever.
      settle { callbacks.onRenderError(PdfWriteException()) }
      view.destroy()
      return true
    }

    override fun onPageFinished(view: WebView, url: String) {
      if (settled || layoutStarted) return
      layoutStarted = true
      document = view.createPrintDocumentAdapter("Document")`);

replace(`        callbacks.onRenderFinished(document, null, numberOfPages)
      }
    }
  }`, `        settle { callbacks.onRenderFinished(document, null, numberOfPages) }
      }
    }
  }`);

replace(`      callbacks.onRenderFinished(document, outputFile, numberOfPages)
    }

    override fun onWriteFailed(error: CharSequence?) {
      callbacks.onRenderError(PdfWriteException())
    }`, `      settle { callbacks.onRenderFinished(document, outputFile, numberOfPages) }
    }

    override fun onWriteFailed(error: CharSequence?) {
      settle { callbacks.onRenderError(PdfWriteException()) }
    }`);

fs.writeFileSync(target, source);
console.log('[fix-expo-print-webview] Kept print WebViews alive until they settle');
