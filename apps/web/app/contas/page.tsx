import { Accounts } from "../../src/accounts/accounts";
import { accountsCopy } from "../../src/accounts/copy";

export default function AccountsPage() {
  return (
    <>
      <h1>{accountsCopy.title}</h1>
      <Accounts />
    </>
  );
}
