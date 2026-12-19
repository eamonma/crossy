// Appearance (design/settings/UX.md, "Appearance", web only). Two rows: the mode, System, Light or
// Dark, where System keeps tracking the device's light or dark setting live (themeModel.ts); and
// the colors, Studio or Crossy pink, each in either mode. The account menu's quick toggle stays
// and writes an explicit Light or Dark; it never touches the colors.
import { useTheme, type Palette, type ThemePreference } from "../useTheme";
import { Copy } from "@crossy/copy/web";
import { Section, Segmented, SettingRow } from "./layout";

const COPY = Copy.settings.appearance;

export function AppearanceSection() {
  const { preference, setPreference, palette, setPalette } = useTheme();
  return (
    <Section id="appearance" title={COPY.title} footer={COPY.footer}>
      <SettingRow
        label={COPY.mode}
        labelId="appearance-mode-label"
        control={
          <Segmented<ThemePreference>
            ariaLabelledBy="appearance-mode-label"
            value={preference}
            options={[
              { value: "system", label: COPY.system, title: COPY.systemTip },
              { value: "light", label: COPY.light },
              { value: "dark", label: COPY.dark },
            ]}
            onChange={setPreference}
          />
        }
      />
      <SettingRow
        label={COPY.palette}
        labelId="appearance-palette-label"
        control={
          <Segmented<Palette>
            ariaLabelledBy="appearance-palette-label"
            value={palette}
            options={[
              { value: "studio", label: COPY.studio },
              { value: "pink", label: COPY.pink },
            ]}
            onChange={setPalette}
          />
        }
      />
    </Section>
  );
}
