import { tagsRulesCopy } from "../../src/tags-rules/copy";
import { TagsRules } from "../../src/tags-rules/tags-rules";
import { pageMetadata } from "../../src/page-metadata";

export const metadata = pageMetadata(tagsRulesCopy.title);

export default function TagsRulesPage() {
  return (
    <>
      <h1>{tagsRulesCopy.title}</h1>
      <TagsRules />
    </>
  );
}
