/**
 * True in a development build (`pnpm build:dev`), false in production (`pnpm build`, which the
 * Chrome and Firefox zips and the Safari copy package). esbuild's define writes the literal, so a
 * production bundle drops every `if (__CROSSY_DEV__)` branch and the code only it reaches.
 */
declare const __CROSSY_DEV__: boolean;
