// Publishing that tells the list of puzzles what came of it. The account's list is asked for only now
// and then, and a puzzle published a moment ago is not to be deleted as one nobody can solve.
import type { PublishedEdition, PublishingPort } from "../contracts";
import type { MakerPuzzles } from "./makerPuzzles";

export function hearing(
  port: PublishingPort,
  puzzles: Pick<MakerPuzzles, "publishedNow">,
): PublishingPort {
  const heard = (id: string, latest: PublishedEdition | undefined): void =>
    puzzles.publishedNow(id, latest?.withdrawnAt === null);
  return {
    ...port,
    async publish(id, ...of) {
      const answer = await port.publish(id, ...of);
      if (answer.status === "published") heard(id, answer.edition);
      return answer;
    },
    async editions(id) {
      const answer = await port.editions(id);
      if (answer.status === "listed") heard(id, answer.editions[0]);
      return answer;
    },
    async withdraw(id, number) {
      const answer = await port.withdraw(id, number);
      if (answer.status === "withdrawn") heard(id, answer.edition);
      return answer;
    },
  };
}
