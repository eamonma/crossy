---
status: descriptive
---

# The invite link's preview: Pulled out

An invite link's 1200x630 preview image (`apps/web/public/og-invite.png`): the Scene's wall, the
gold cell slid out of its slot toward you, as a chair is pulled out from a table. Crosstopher sits
beside the empty slot, awake. The preview's title says it: "Saved you a seat" (`join.link.title`).

The owner's ruling, 2026-12-14: "let's do the pulled out invite card". Chosen over Saved seat (the
Scene's room with the line set in type beside him), Panton (the grid as a floor, a bone S-chair on
the gold cell) and Lamp's on (lights off by moonlight, the gold cell as the lamp).

The art carries no words. The title already says "Saved you a seat", and type set at 1200 px is
unreadable in a 266 px iMessage bubble.

## Files

- `invite.py`: runs the icon's own `scene.py` up to its render, then slides the gold cell out of its
  slot (`PULL`). Writes a packed `.blend` (`BLEND`) before rendering.
- `render.sh`: the render and its args (his look is the shipped icon's), then `plate.py`.
- `plate.py`: lays the render (straight alpha over the wall's shadow catcher) on its ground,
  `#D6D2C8`, in linear light, as an opaque 1200x630 PNG.
- `pulled.png`: that plate. `scripts/og-generate.ts` reads it as `PLATES.invite` and draws it full
  bleed (`brandOgCardSvg` with `bleed: true`).
- `ARGS.txt`: the args of the committed render.

## Reproduce (on the render box, see the `ea-boats` skill)

```sh
git archive HEAD docs/design/logo/app-icon/crosstopher/scene.py docs/design/crosstopher/invite \
  | tar -x -C "$S"
BLENDER="flatpak run org.blender.Blender" OUT=$PWD/out bash docs/design/crosstopher/invite/render.sh
```

Then copy `out/pulled.png` here and run `pnpm og:gen`. One render at 400 samples takes about 7 s
on the RTX 3090.
