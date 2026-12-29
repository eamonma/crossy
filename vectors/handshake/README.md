---
status: normative
---

# Handshake vectors

`utc-offset.json` pins `utcOffsetMinutes`, how far a member's clock is from UTC, in the first message
an app sends (PROTOCOL.md section 2). It was written before the code it pins (section 13).

A case is one `hello` as parsed JSON and what the server keeps of it.

- `frame`: the frame, not pre-validated.
- `then.hello`: the decoded `hello`, exactly. A key absent from it must be absent from the result,
  the flare family's rule and not the v1 one.

The rule: a whole number of minutes from -720 to 840, east of UTC positive, is kept. Anything else is
ignored, and the `hello` is as good as one without it. No case is refused, which is the point: a clock
that makes no sense never keeps anybody out of a room.

Readers, each by path:

- `packages/protocol` runs every case through the codec the session decodes with.
- iOS and Android only ever send a `hello`. Each takes the cases that keep an offset and carry no field
  of another name, and checks that it writes exactly that frame.

The family sits at the top level, not under `vectors/v1/`, so the closed v1 runners never glob it.
