"use client";

import { QRCodeSVG } from "qrcode.react";

export function TotpQrCode({ uri, label }: { uri: string; label: string }) {
  return (
    <div
      className="inline-flex rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] p-3"
      role="img"
      aria-label={label}
    >
      <QRCodeSVG value={uri} size={192} includeMargin />
    </div>
  );
}

export default TotpQrCode;
