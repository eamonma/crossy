package crossy.studio.desk

import crossy.studio.NodeProcess

/** A desk over node, with the program the app ships with. */
fun onDesk(words: WordList = WordList { null }, test: suspend TestDesk.() -> Unit) =
    onDesk(NodeHost(), StudioFiles({ NodeProcess.PROGRAM }, words), test = test)
