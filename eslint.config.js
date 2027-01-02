import js from "@eslint/js";
import { plugin as shadcn } from "@shadcn/lint";
import tseslint from "typescript-eslint";

// The REST fetch fence (INV-11), shared by every block that sets no-restricted-syntax on web
// files: flat config replaces a rule's options per block, it never merges them.
const restFetchFence = {
  selector: "CallExpression[callee.name='fetch']",
  message:
    "Route REST through the authedFetch seam (src/net/authedFetch.ts) so a 401 gets one refresh-and-retry (INV-11). Raw fetch() belongs only in src/net/. The unauthenticated config load uses globalThis.fetch by design.",
};

// React calls whatever an effect or a ref callback returns when it is done with it, and a newer browser answers a scroll
// with a promise, so `useEffect(() => el.scrollTo(0, 0))` takes the page down there. TypeScript refuses any other
// promise in that place, and lets these by: its DOM types still say that they return nothing.
const SCROLL =
  "CallExpression[callee.property.name=/^scroll(To|By|IntoView)?$/]";
const handedBack = [
  `ArrowFunctionExpression > ${SCROLL}.body`,
  `ArrowFunctionExpression > ChainExpression.body > ${SCROLL}`,
  `:function ReturnStatement > ${SCROLL}`,
  `:function ReturnStatement > ChainExpression > ${SCROLL}`,
];
const scrollHandedBack = [
  "CallExpression[callee.name=/^use(Layout|Insertion)?Effect$/]",
  "JSXAttribute[name.name='ref'] > JSXExpressionContainer",
]
  .flatMap((where) => handedBack.map((what) => `${where} > ${what}`))
  .map((selector) => ({
    selector,
    message:
      "Put the scroll in braces: () => { el.scrollTo(0, 0); }. A browser may return a promise, and React calls what this returns.",
  }));

// The copy ratchet (docs/design/copy-catalog.md, "The ratchet"): in a UI moved onto the copy
// catalog, a user-facing string literal fails lint. Covered: JSX text and string children, the
// attributes a person reads or hears (aria-label, aria-description, title, placeholder, alt),
// the copy props the Settings grammar takes (label, description, ariaLabel, intro, footer), and
// an object's label or title. A literal counts when it holds an ASCII letter, so punctuation
// (" · "), an empty alt, and expressions pass.
const COPY_ATTRS =
  "/^(aria-label|aria-description|aria-roledescription|aria-valuetext|aria-placeholder|title|placeholder|alt|label|description|ariaLabel|intro|footer)$/";
const COPY_MESSAGE =
  "User-facing text comes from the copy catalog (copy/*.yaml, read through @crossy/copy/web, or @crossy/copy/studio in the Studio). Add or reuse a key, run `pnpm copy:gen`, and read the accessor here.";
const copyRatchet = [
  "JSXText[value=/[A-Za-z]/]",
  "JSXElement > JSXExpressionContainer > Literal[value=/[A-Za-z]/]",
  "JSXElement > JSXExpressionContainer > TemplateLiteral > TemplateElement[value.raw=/[A-Za-z]/]",
  `JSXAttribute[name.name=${COPY_ATTRS}] > Literal[value=/[A-Za-z]/]`,
  `JSXAttribute[name.name=${COPY_ATTRS}] > JSXExpressionContainer > Literal[value=/[A-Za-z]/]`,
  `JSXAttribute[name.name=${COPY_ATTRS}] > JSXExpressionContainer > TemplateLiteral > TemplateElement[value.raw=/[A-Za-z]/]`,
  "Property[key.name=/^(label|title|ariaLabel|description)$/] > Literal[value=/[A-Za-z]/]",
].map((selector) => ({ selector, message: COPY_MESSAGE }));

// The extension's copy ratchet (docs/design/copy-catalog.md §9). The extension builds DOM by
// hand, so the ratchet watches the sinks: a text or spoken property assigned a literal (alone,
// in a concatenation or on one side of a choice), setAttribute on a spoken attribute, markup
// assigned as HTML that holds words or a spoken attribute, the DOM methods that take text, and
// a view object's label, title or line. Same letter test as above.
const EXT_TEXT_PROPS =
  "/^(textContent|innerText|title|placeholder|ariaLabel|ariaDescription|alt)$/";
const EXT_SPOKEN_ATTRS =
  "/^(aria-label|aria-description|aria-roledescription|aria-valuetext|aria-placeholder|title|placeholder|alt)$/";
const EXT_TEXT_METHODS =
  "/^(replaceChildren|append|prepend|before|after|replaceWith|createTextNode|insertAdjacentText)$/";
const EXT_MARKUP =
  '/>[^<>]*[A-Za-z]|(aria-label|title|placeholder|alt)="[^"]*[A-Za-z]/';
const EXT_COPY_MESSAGE =
  "User-facing text comes from the copy catalog (copy/*.yaml, read through @crossy/copy/extension). Add or reuse a key, run `pnpm copy:gen`, and read the accessor here.";
const textSink = `AssignmentExpression[left.property.name=${EXT_TEXT_PROPS}]`;
const extensionCopyRatchet = [
  `${textSink} > Literal[value=/[A-Za-z]/]`,
  `${textSink} > TemplateLiteral > TemplateElement[value.raw=/[A-Za-z]/]`,
  `${textSink} > BinaryExpression[operator='+'] Literal[value=/[A-Za-z]/]`,
  `${textSink} > ConditionalExpression > Literal[value=/[A-Za-z]/]`,
  `CallExpression[callee.property.name='setAttribute'][arguments.0.value=${EXT_SPOKEN_ATTRS}] > Literal:nth-child(2)[value=/[A-Za-z]/]`,
  `CallExpression[callee.property.name='setAttribute'][arguments.0.value=${EXT_SPOKEN_ATTRS}] > TemplateLiteral:nth-child(2) > TemplateElement[value.raw=/[A-Za-z]/]`,
  `AssignmentExpression[left.property.name=/^(innerHTML|outerHTML)$/] > Literal[value=${EXT_MARKUP}]`,
  `AssignmentExpression[left.property.name=/^(innerHTML|outerHTML)$/] > TemplateLiteral > TemplateElement[value.raw=${EXT_MARKUP}]`,
  `CallExpression[callee.property.name=${EXT_TEXT_METHODS}] > Literal[value=/[A-Za-z]/]`,
  `CallExpression[callee.property.name=${EXT_TEXT_METHODS}] > TemplateLiteral > TemplateElement[value.raw=/[A-Za-z]/]`,
  "Property[key.name=/^(label|title|line)$/] > Literal[value=/[A-Za-z]/]",
  "Property[key.name=/^(label|title|line)$/] > TemplateLiteral > TemplateElement[value.raw=/[A-Za-z]/]",
].map((selector) => ({ selector, message: EXT_COPY_MESSAGE }));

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
      // Gradle's output (test reports ship a generated report.js), gitignored like dist/.
      "apps/android/**/build/**",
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
      "no-restricted-syntax": ["error", restFetchFence, ...scrollHandedBack],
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
      "apps/web/src/ui/EmailFlow.tsx",
      "apps/web/src/extensionEmail/**/*.tsx",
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
      "apps/web/src/party/**/*.tsx",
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
      "apps/web/src/crews/**/*.tsx",
      "apps/web/src/newGame/**/*.tsx",
    ],

    ignores: ["apps/web/src/**/*.test.tsx", "apps/web/src/**/*.test-util.tsx"],
    rules: {
      "no-restricted-syntax": [
        "error",
        restFetchFence,
        ...scrollHandedBack,
        ...copyRatchet,
      ],
    },
  },
  // The extension's copy ratchet: every source, since every surface it has reads the catalog
  // (popup, options, the pill, and the code-keyed lines). Tests and their synthetic puzzle
  // fixtures are exempt.
  {
    files: ["apps/extension/src/**/*.ts"],
    ignores: [
      "apps/extension/src/**/*.test.ts",
      "apps/extension/src/**/fixtures.ts",
    ],
    rules: {
      "no-restricted-syntax": ["error", ...extensionCopyRatchet],
    },
  },
  // A browser test waits for the thing itself, never for time, and by the one helper there is for it: a
  // test that sleeps passes until the day the machine is slow (e2e/src/settle.ts, room.ts, browser.ts).
  {
    files: ["e2e/src/**/*.spec.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector:
            "CallExpression[callee.property.name='waitForTimeout'], CallExpression[callee.name=/^(setTimeout|delay|sleep)$/]",
          message:
            "Wait for the thing itself: a web assertion, or settle, frames, atRest or staysAt (e2e/src/settle.ts). pauseFor takes a reason, for the rare time that none of them can.",
        },
        {
          selector:
            "BinaryExpression[right.value=/^(live|completed)$/] > :matches(ChainExpression, MemberExpression)",
          message:
            "Wait for a room with live or solved, or open one with openRoom (e2e/src/room.ts).",
        },
        {
          selector:
            "ImportSpecifier[imported.name=/^(chromium|firefox|webkit)$/]",
          message:
            "Open the browser with launchBrowser (e2e/src/browser.ts), which reaches no other machine.",
        },
      ],
    },
  },
  // The design-system rules (apps/web/TOKENS.md). Web source only; tests are exempt, as in the
  // blocks above. Findings that predate the rules sit in eslint-suppressions.json, so only a new
  // one fails. After fixing one, run `eslint . --prune-suppressions` and commit the smaller file.
  // `pnpm lint` tolerates a stale entry, so a fix merged from another branch cannot turn main red;
  // `pnpm ds:validate --ci` fails one in a file the change touched, and fails a count that grew.
  {
    files: ["apps/web/src/**/*.ts", "apps/web/src/**/*.tsx"],
    ignores: ["apps/web/src/**/*.test.ts", "apps/web/src/**/*.test.tsx"],
    plugins: { shadcn },
    settings: {
      shadcn: {
        note: "See apps/web/TOKENS.md and the component's .meta.ts for what to use instead.",
      },
    },
    rules: {
      "shadcn/no-restyle": [
        "error",
        {
          allow: ["layout"],
          contracts: [
            // A fallback's face and initial take the member's colour, which only the caller knows.
            {
              pattern: "^AvatarFallback$",
              allow: ["layout", "bg-color", "text-color"],
            },
          ],
        },
      ],
      "shadcn/no-raw-colors": "error",
      "shadcn/no-arbitrary-values": "error",
    },
  },
  // The system components define the styling the rules above protect.
  {
    files: ["apps/web/src/components/ui/**"],
    rules: {
      "shadcn/no-restyle": "off",
      "shadcn/no-arbitrary-values": "off",
    },
  },
);
