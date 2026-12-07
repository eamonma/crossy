import js from "@eslint/js";
import tseslint from "typescript-eslint";

// The REST fetch fence (INV-11), shared by every block that sets no-restricted-syntax on web
// files: flat config replaces a rule's options per block, it never merges them.
const restFetchFence = {
  selector: "CallExpression[callee.name='fetch']",
  message:
    "Route REST through the authedFetch seam (src/net/authedFetch.ts) so a 401 gets one refresh-and-retry (INV-11). Raw fetch() belongs only in src/net/. The unauthenticated config load uses globalThis.fetch by design.",
};

// The copy ratchet (docs/design/copy-catalog.md, "The ratchet"): in a UI moved onto the copy
// catalog, a user-facing string literal fails lint. Covered: JSX text and string children, the
// attributes a person reads or hears (aria-label, aria-description, title, placeholder, alt),
// the copy props the Settings grammar takes (label, description, ariaLabel, intro, footer), and
// an object's label or title. A literal counts when it holds an ASCII letter, so punctuation
// (" · "), an empty alt, and expressions pass.
const COPY_ATTRS =
  "/^(aria-label|aria-description|aria-roledescription|aria-valuetext|aria-placeholder|title|placeholder|alt|label|description|ariaLabel|intro|footer)$/";
const COPY_MESSAGE =
  "User-facing text comes from the copy catalog (copy/*.yaml, read through @crossy/copy/web). Add or reuse a key, run `pnpm copy:gen`, and read the accessor here.";
const copyRatchet = [
  "JSXText[value=/[A-Za-z]/]",
  "JSXElement > JSXExpressionContainer > Literal[value=/[A-Za-z]/]",
  "JSXElement > JSXExpressionContainer > TemplateLiteral > TemplateElement[value.raw=/[A-Za-z]/]",
  `JSXAttribute[name.name=${COPY_ATTRS}] > Literal[value=/[A-Za-z]/]`,
  `JSXAttribute[name.name=${COPY_ATTRS}] > JSXExpressionContainer > Literal[value=/[A-Za-z]/]`,
  `JSXAttribute[name.name=${COPY_ATTRS}] > JSXExpressionContainer > TemplateLiteral > TemplateElement[value.raw=/[A-Za-z]/]`,
  "Property[key.name=/^(label|title|ariaLabel|description)$/] > Literal[value=/[A-Za-z]/]",
].map((selector) => ({ selector, message: COPY_MESSAGE }));

export default tseslint.config(
  {
    ignores: [
      "**/node_modules/**",
      "**/dist/**",
      "**/dist-firefox/**",
      // The extension's built output, mirrored into the iOS app as a committed
      // derived cache (sync-safari-extension.sh) so the Xcode build stays node-free.
      // It is dist/ under another name, never hand-edited, never linted.
      "apps/ios/Crossy/SafariResources/**",
      "**/coverage/**",
      ".claude/**",
      ".agents/**",
    ],
  },
  js.configs.recommended,
  {
    files: ["**/*.ts", "**/*.tsx"],
    extends: [...tseslint.configs.recommended],
  },
  {
    files: ["**/*.cjs"],
    languageOptions: {
      sourceType: "commonjs",
      globals: {
        module: "writable",
        require: "readonly",
        __dirname: "readonly",
      },
    },
  },
  // The REST fetch fence (INV-11). Raw fetch() belongs only in the authenticated seam
  // (apps/web/src/net/authedFetch.ts), where a server 401 gets one refresh-and-retry so a stale
  // access token never surfaces the sign-in gate. Everywhere else in the web app a REST call must
  // ride that seam. This is the structural twin of INV-6's "structural, not runtime discipline":
  // the rule, not a reviewer, keeps the game loader (and future code) on the seam. Tests stub the
  // global directly and the seam itself owns the raw call, so both are excluded below.
  {
    files: ["apps/web/src/**/*.ts", "apps/web/src/**/*.tsx"],
    ignores: [
      "apps/web/src/**/*.test.ts",
      "apps/web/src/**/*.test.tsx",
      "apps/web/src/net/**",
    ],
    rules: {
      "no-restricted-syntax": ["error", restFetchFence],
    },
  },
  // The copy ratchet on the surfaces already on the catalog: Settings (19.1), arrival and shell,
  // the lobby, the room, and the completed room's post-game (19.3). Widen `files` as each surface
  // moves. Tests are exempt: they name what the page shows.
  {
    files: [
      "apps/web/src/ui/Settings.tsx",
      "apps/web/src/ui/settings/**/*.tsx",
      "apps/web/src/ui/Landing.tsx",
      "apps/web/src/ui/AuthBar.tsx",
      "apps/web/src/ui/GuestSignIn.tsx",
      "apps/web/src/ui/ContinueAnotherWay.tsx",
      "apps/web/src/ui/AuthConfirm.tsx",
      "apps/web/src/ui/DisplayNameOnboarding.tsx",
      "apps/web/src/ui/TopBar.tsx",
      "apps/web/src/ui/primitives.tsx",
      "apps/web/src/components/ui/sidebar.tsx",
      "apps/web/src/components/ui/dialog.tsx",
      "apps/web/src/components/ui/sheet.tsx",
      "apps/web/src/ui/AppShell.tsx",
      "apps/web/src/ui/Home.tsx",
      "apps/web/src/ui/CreateGame.tsx",
      "apps/web/src/ui/SpectateBanner.tsx",
      "apps/web/src/ui/AbandonedNotice.tsx",
      "apps/web/src/ui/PartyView.tsx",
      "apps/web/src/reactions/ReactionTray.tsx",
      "apps/web/src/reactions/ReactionHud.tsx",
      "apps/web/src/LiveApp.tsx",
      "apps/web/src/ui/GameToolbar.tsx",
      "apps/web/src/ui/SolvingNow.tsx",
      "apps/web/src/ui/Clues.tsx",
      "apps/web/src/ui/CrosswordGrid.tsx",
      "apps/web/src/ui/Keyboard.tsx",
      "apps/web/src/ui/checkVote/*.tsx",
      "apps/web/src/ui/PanelTabs.tsx",
      "apps/web/src/ui/AnalysisPanel.tsx",
      "apps/web/src/ui/MomentumRibbon.tsx",
      "apps/web/src/ui/CompletedMosaic.tsx",
      "apps/web/src/ui/ContributionMosaic.tsx",
      "apps/web/src/ui/CopyButton.tsx",
      "apps/web/src/share/ShareCardButton.tsx",
    ],

    ignores: ["apps/web/src/**/*.test.tsx"],
    rules: {
      "no-restricted-syntax": ["error", restFetchFence, ...copyRatchet],
    },
  },
);
