import Link from "next/link";
import { contactEmail, helpCopy as text, type HelpQuestion } from "./copy";
import styles from "./help.module.css";

function Question({ question, answer, link }: HelpQuestion) {
  return (
    <details className={styles.question}>
      <summary>{question}</summary>
      {answer.map((paragraph) => (
        <p key={paragraph}>{paragraph}</p>
      ))}
      {link && (
        <Link className={styles.link} href={link.href}>
          {link.label}
        </Link>
      )}
    </details>
  );
}

/** Página de ajuda (#412). Não lê nada da conta: abre igual com e sem login. */
export function Help() {
  return (
    <div className={styles.help}>
      <h1>{text.title}</h1>
      <p>{text.intro}</p>
      <section className={styles.safety}>
        <h2>{text.safety.heading}</h2>
        <p>{text.safety.text}</p>
      </section>
      {text.groups.map(({ heading, questions }) => (
        <section key={heading} className="card">
          <h2>{heading}</h2>
          {questions.map((item) => (
            <Question key={item.question} {...item} />
          ))}
        </section>
      ))}
      <section className="card">
        <h2>{text.contact.heading}</h2>
        {contactEmail ? (
          <>
            <p>{text.contact.intro}</p>
            <a className={styles.link} href={`mailto:${contactEmail}`}>
              {contactEmail}
            </a>
          </>
        ) : (
          <p>{text.contact.pending}</p>
        )}
      </section>
    </div>
  );
}
