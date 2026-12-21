"use client";

import { Card } from "../components";
import { useAdmin } from "./admin-panel";
import { adminCopy } from "./copy";
import { MaskedValue } from "./masked-value";

const text = adminCopy.home;

export function AdminHome() {
  const { client, email } = useAdmin();
  return (
    <>
      <h1>{adminCopy.title}</h1>
      <Card title={text.account}>
        <dl className="data-facts">
          <dt>{text.email}</dt>
          <dd>
            <MaskedValue
              label={text.email.toLowerCase()}
              masked={email}
              reveal={() => client.revealEmail()}
            />
          </dd>
        </dl>
        <p className="muted">{text.masked}</p>
        <p className="muted">{text.session}</p>
      </Card>
    </>
  );
}
