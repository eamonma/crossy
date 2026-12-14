import type { ComponentMeta } from "@/components/ui/component-meta";

export const segmentedMeta = {
  component: "Segmented",
  whenNotToUse: [],
  limits: { maxLabelChars: 20 },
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
  whenNotToUse: [],
  example: `<InlineError
  message={error === null ? null : displayNameErrorOf(error)}
  className="mt-2"
/>`,
} satisfies ComponentMeta;
