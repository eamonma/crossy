import type { ComponentMeta } from "@/components/ui/component-meta";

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
