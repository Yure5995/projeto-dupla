import { ConversationSample } from "../../../src/admin/conversations/conversation-sample";
import { conversationsCopy } from "../../../src/admin/conversations/copy";
import { adminCopy } from "../../../src/admin/copy";
import { pageMetadata } from "../../../src/page-metadata";

export const metadata = pageMetadata(`${conversationsCopy.title} · ${adminCopy.title}`);

export default function Page() {
  return <ConversationSample />;
}
