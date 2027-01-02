import { afterEach, expect, it, vi } from "vitest";
import { waitFor } from "./waitFor";

afterEach(() => void vi.useRealTimers());

it("waits for what takes longer than a second, and has its answer", async () => {
  let came = false;
  setTimeout(() => (came = true), 1_200);
  const answer = await waitFor(() => {
    expect(came).toBe(true);
    return "here";
  });
  expect(answer).toBe("here");
});

it("moves a test's own clock as it looks", async () => {
  vi.useFakeTimers();
  let came = false;
  setTimeout(() => (came = true), 200);
  const from = Date.now();
  await waitFor(() => expect(came).toBe(true));
  expect(Date.now() - from).toBe(200);
});
