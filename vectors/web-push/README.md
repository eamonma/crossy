---
status: normative
---

# Web push vectors

What a browser is sent. The law is PROTOCOL.md section 12d, "In a browser", and section 12h, "On a phone". Which
browser a body of `POST /devices` names is `vectors/crews/devices.json`.

The family has a folder of its own because no phone reads it. Its reader is `packages/protocol`, whose functions
the session sends by.

## `notification.json`

`site` is the website's own address, which every case is made for. `given` is one invitation (`invitation`) or one
ask (`ask`) with the words the API chose for it, in the shape of `made` in `vectors/crews/notification.json` and
`vectors/asks/notification.json`. `then` is exact: a field that is not listed is not there.

- `message` is what is sealed and sent, as JSON. `data` holds ids and which clue, and no words. No case holds a
  letter, a pattern of a word or a room's invite code (INV-6).
- `topic` is the invitation's id with no hyphens, or the room's for an ask, and `tag` is the same: 32 characters,
  which is the most RFC 8030 allows. A new message takes the place of one that is still on its way.
- `urgency` is `high`, or `normal` for an ask that makes no sound, which is `silent`.
- `expiresAt` is that of the phones' notification. The sender turns it into a time to live.
- `title` is 300 characters at most and `body` 200, counted as code points. A longer one is cut to one fewer, with
  the `…` last. No name or title anybody can choose today is that long unless its characters are made of many.
