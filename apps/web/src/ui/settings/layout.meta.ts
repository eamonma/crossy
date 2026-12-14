import type { ComponentMeta } from "@/components/ui/component-meta";

export const segmentedMeta = {
  component: "Segmented",
  whenNotToUse: [
    {
      when: "The segments switch between panels of content: Clues and Analysis.",
      why: "Segmented is a radio group that sets a value. Switching panels needs tab roles tied to their panels.",
      instead: 'PanelTabs with variant="segment".',
    },
  ],
  limits: { maxLabelChars: 19 },
  example: `<Segmented<ThemePreference>
  ariaLabel={COPY.title}
  value={preference}
  options={[
    { value: "system", label: COPY.system, title: COPY.systemTip },
    { value: "light", label: COPY.light },
    { value: "dark", label: COPY.dark },
  ]}
  onChange={setPreference}
/>`,
} satisfies ComponentMeta;

export const spinnerMeta = {
  component: "Spinner",
  whenNotToUse: [],
  example: `<Button
  variant="inverse"
  size="lg"
  disabled={!ready || saving}
  aria-busy={saving}
  onClick={() => void save()}
>
  {saving && <Spinner />}
  {COPY.save}
</Button>`,
} satisfies ComponentMeta;

export const inlineErrorMeta = {
  component: "InlineError",
  whenNotToUse: [
    {
      when: "The error belongs to the sign-in controls, their dialog or the name step.",
      why: "Those surfaces set errors a step larger and mark them with an icon, so the message never rests on colour alone.",
      instead: "ErrorLine from ui/ErrorLine.tsx.",
    },
  ],
  example: `<InlineError
  message={error === null ? null : displayNameErrorOf(error)}
  className="mt-2"
/>`,
} satisfies ComponentMeta;
