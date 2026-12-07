// Installs EnglishCopy before every test class in :ui (registered through
// META-INF/services/org.junit.jupiter.api.extension.Extension, with autodetection switched on in
// junit-platform.properties). A test that reaches Copy only through a model, such as
// TitleLabelsVectorTests reading labels through TitleLadder.card, then reads the generated English
// whatever order the classes run in.

package crossy.ui.copy

import org.junit.jupiter.api.extension.BeforeAllCallback
import org.junit.jupiter.api.extension.ExtensionContext

class EnglishCopyExtension : BeforeAllCallback {
    override fun beforeAll(context: ExtensionContext) = EnglishCopy.install()
}
