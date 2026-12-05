// Appearance (design/settings/UX.md, "Appearance", web only): System, Light, Dark. System keeps
// tracking the device's light or dark setting live (themeModel.ts). The account menu's quick
// toggle stays and writes an explicit Light or Dark.
import { useTheme, type ThemePreference } from "../useTheme";
import { SETTINGS_COPY } from "./copy";
import { Section, Segmented } from "./layout";

const COPY = SETTINGS_COPY.appearance;

export function AppearanceSection() {
  const { preference, setPreference } = useTheme();
  return (
    <Section
      id="appearance"
      title={SETTINGS_COPY.sections.appearance}
      footer={COPY.footer}
    >
      <div className="pt-3">
        <Segmented<ThemePreference>
          ariaLabel={SETTINGS_COPY.sections.appearance}
          value={preference}
          options={[
            { value: "system", label: COPY.system, title: COPY.systemTip },
            { value: "light", label: COPY.light },
            { value: "dark", label: COPY.dark },
          ]}
          onChange={setPreference}
        />
      </div>
    </Section>
  );
}
