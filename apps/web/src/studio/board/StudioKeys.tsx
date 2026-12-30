// The phone's letter keys, for the Studio: the solve screen's keys, typing into the open puzzle the
// way a computer's keyboard does.
import { useSource } from "../../grid/source";
import { Keyboard } from "../../ui/Keyboard";
import { useNavPrefs } from "../../ui/useNavPrefs";
import { useStudio } from "../contracts";
import type { StudioStore } from "../contracts";
import { boardInput } from "@crossy/studio-desk";

export function StudioKeys({ studio }: { studio: StudioStore }) {
  const editable = useStudio(studio, (s) => s.editable);
  const input = boardInput(studio);
  const rebus = useSource(input.rebus);
  const { prefs } = useNavPrefs();
  return (
    <Keyboard
      disabled={!editable}
      onKey={(key) =>
        input
          .read(
            {
              key,
              shiftKey: false,
              ctrlKey: false,
              metaKey: false,
              altKey: false,
            },
            prefs,
          )
          ?.forEach(input.send)
      }
      rebus={{
        open: rebus !== null,
        onPress: () => input.pressRebus(prefs),
      }}
    />
  );
}
