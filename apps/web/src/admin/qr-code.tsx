import qrcode from "qrcode-generator";

/**
 * QR code desenhado no próprio navegador (docs/PAINEL-ADMIN.md): o `otpauthUrl` leva o segredo e não pode ir
 * para um site que gera QR code, para o log nem para o armazenamento do navegador.
 */
export function QrCode({ value, label }: { value: string; label: string }) {
  const code = qrcode(0, "M");
  code.addData(value);
  code.make();
  const size = code.getModuleCount();
  const margin = 4;
  const cells: string[] = [];
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      if (code.isDark(row, col)) cells.push(`M${col + margin} ${row + margin}h1v1h-1z`);
    }
  }
  const box = size + margin * 2;
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${box} ${box}`}
      width={box * 5}
      height={box * 5}
      shapeRendering="crispEdges"
    >
      <rect width={box} height={box} fill="#ffffff" />
      <path d={cells.join("")} fill="#000000" />
    </svg>
  );
}
