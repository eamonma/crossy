// The little JavaScript that stands between the app and the Studio's program in an engine: an app speaks to an engine in
// text, one script at a time, and the program speaks whenever it likes.
package crossy.studio.desk

internal object HostScripts {
    /**
     * `desk.call` asks the program for something. What it promised is done before the next script runs, so what came of a call
     * is taken by the next one: `desk.take` has the answer, what was told meanwhile, what is new to draw, and the document if
     * it is another one. `ids` is one nobody else has, and every id the program makes begins with it.
     */
    fun desk(ids: String) = """
        var desk = (() => {
          const told = [], outside = { now: 0, seed: 0 };
          let count = 0, isOpen = false, isNew = false, isSaving = false, have = {}, looks = {};
          let answer = null, fault = null;
          const program = Studio.desk({
            tell(what, text) {
              if (what === "changed") isNew = true;
              else if (what === "save") isSaving = true;
              else told.push([what, text]);
            },
            now: () => outside.now,
            elapsed: () => Date.now(),
            newId: () => "$ids-" + ++count,
            newSeed: () => outside.seed,
          });
          const trying = (work) => {
            try { work(); } catch (error) { fault = String(error); }
            return "";
          };
          return {
            call: (now, seed, name, ...said) => trying(() => {
              Object.assign(outside, { now, seed });
              answer = program[name](...said) ?? null;
              // What was told as one puzzle closed is not about the next.
              if (name === "open") isSaving = false;
            }),
            opened() { isOpen = isNew = true; have = {}; return ""; },
            look(parts, commands) { looks = { parts, commands }; isNew = true; return ""; },
            take() {
              const out = { told };
              trying(() => {
                if (isOpen && isNew) {
                  isNew = false;
                  out.read = JSON.parse(program.read(JSON.stringify({ ...looks, have })));
                  have = { ...have, ...out.read.versions };
                }
                if (isOpen && isSaving) {
                  isSaving = false;
                  out.document = program.document();
                }
              });
              const text = JSON.stringify({ ...out, answer, fault });
              told.length = 0;
              answer = fault = null;
              return text;
            },
          };
        })();
        "";
    """.trimIndent()

    /** `filler.turn` goes on with a search for some milliseconds, and has what has been said since the last one. */
    val FILLER = """
        var filler = (() => {
          const said = [], turns = [];
          const program = Studio.filler({
            send: (text) => void said.push(text),
            elapsed: () => Date.now(),
            later: (run) => void turns.push(run),
          });
          return {
            hear(text) { program.hear(text); return ""; },
            load(bytes) { program.load(new Uint8Array(bytes)); },
            loadWords(json) { program.loadWords(json); return ""; },
            turn() {
              turns.shift()?.();
              return JSON.stringify({ said: said.splice(0), more: turns.length > 0 });
            },
          };
        })();
        "";
    """.trimIndent()
}
