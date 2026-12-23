import { cookies } from "next/headers";
import Link from "next/link";
import { AccountCard } from "../../src/auth/account-card";
import { copy } from "../../src/copy";
import { Card } from "../../src/components";
import { debtCopy } from "../../src/debts/copy";
import { helpCopy } from "../../src/help/copy";
import { legalCopy } from "../../src/legal/content";
import { netWorthCopy } from "../../src/net-worth/copy";
import { PremiumCard } from "../../src/premium/premium";
import { profileCopy } from "../../src/profile/copy";
import { reminderCopy } from "../../src/reminders/copy";
import { rightsCopy } from "../../src/rights/copy";
import { securityCopy } from "../../src/security/copy";
import { pageMetadata } from "../../src/page-metadata";
import { ThemePicker } from "../../src/theme";
import { themeCookie, themeFrom } from "../../src/theme-value";

export const metadata = pageMetadata(copy.sections.mais.title);

export default async function Page() {
  const text = copy.sections.mais;
  const theme = themeFrom((await cookies()).get(themeCookie)?.value);
  return (
    <>
      <h1>{text.title}</h1>
      <div className="grid">
        <AccountCard />
        <Card title={profileCopy.title}>
          <Link className="auth-link" href="/perfil">
            {profileCopy.open}
          </Link>
        </Card>
        <Card title={reminderCopy.title}>
          <Link className="auth-link" href="/lembretes">
            {reminderCopy.open}
          </Link>
        </Card>
        <Card title={securityCopy.title}>
          <Link className="auth-link" href="/seguranca">
            {securityCopy.open}
          </Link>
        </Card>
        <Card title={debtCopy.title}>
          <Link className="auth-link" href="/dividas">
            {debtCopy.title}
          </Link>
        </Card>
        <Card title={rightsCopy.card}>
          <Link className="auth-link" href="/direitos">
            {rightsCopy.open}
          </Link>
        </Card>
        <Card title={netWorthCopy.title}>
          <Link className="auth-link" href="/patrimonio">
            {netWorthCopy.open}
          </Link>
        </Card>
        <Card title={text.appearance}>
          <ThemePicker initialTheme={theme} />
        </Card>
        <PremiumCard />
        <Card title={helpCopy.title}>
          <Link className="auth-link" href="/ajuda">
            {helpCopy.open}
          </Link>
        </Card>
        <Card title={text.privacy}>
          <ul className="rows">
            {legalCopy.links.map(({ href, label }) => (
              <li key={href}>
                <Link href={href}>{label}</Link>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
