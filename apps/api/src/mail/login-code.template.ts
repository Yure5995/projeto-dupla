import { CODE_VALID_MINUTES, MAIL_TEXTS } from "./mail.texts";

export function renderLoginCodeEmail(code: string): string {
  const escapedCode = code.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${MAIL_TEXTS.loginCode.subject}</title>
</head>
<body style="margin:0;background:#eef5ff;color:#14213d;font-family:Arial,sans-serif">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#eef5ff">
    <tr><td align="center" style="padding:32px 16px">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background:#ffffff;border:1px solid #d6e3f5;border-radius:24px">
        <tr><td style="padding:32px;text-align:left">
          <p style="margin:0 0 20px;color:#1f5bd8;font-size:22px;font-weight:bold">Rumo</p>
          <h1 style="margin:0 0 12px;font-size:26px;line-height:1.2">Seu código para entrar</h1>
          <p style="margin:0 0 20px;color:#4a5672;font-size:16px;line-height:1.5">Digite este código na tela de entrada do Rumo.</p>
          <p style="margin:0;padding:20px 10px;border:1px solid #d6e3f5;border-radius:14px;background:#eef5ff;text-align:center;color:#14213d;font-family:Consolas,monospace;font-size:32px;font-weight:bold;letter-spacing:0.12em">${escapedCode}</p>
          <p style="margin:16px 0 0;font-size:15px;line-height:1.5">O código vale por <strong>${CODE_VALID_MINUTES} minutos</strong>. Mantenha-o só com você.</p>
          <p style="margin:24px 0 0;padding-top:16px;border-top:1px solid #d6e3f5;color:#4a5672;font-size:14px;line-height:1.5">Se não foi você que pediu, ignore este e-mail.</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}
