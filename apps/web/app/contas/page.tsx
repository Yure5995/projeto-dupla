import { Accounts } from "../../src/accounts/accounts";
import { accountsCopy } from "../../src/accounts/copy";
import { pageMetadata } from "../../src/page-metadata";

export const metadata = pageMetadata(accountsCopy.title);

export default function AccountsPage() {
  return (
    <>
      <h1>{accountsCopy.title}</h1>
      <Accounts />
    </>
  );
}
