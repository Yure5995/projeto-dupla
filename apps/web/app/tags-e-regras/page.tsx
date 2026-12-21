import { tagsRulesCopy } from "../../src/tags-rules/copy";
import { TagsRules } from "../../src/tags-rules/tags-rules";

export default function TagsRulesPage() {
  return (
    <>
      <h1>{tagsRulesCopy.title}</h1>
      <TagsRules />
    </>
  );
}
