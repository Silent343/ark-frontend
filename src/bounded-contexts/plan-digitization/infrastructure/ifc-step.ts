// IFC-SPF serialization. IFC4 schema and exchange:
// https://standards.buildingsmart.org/IFC/RELEASE/IFC4/ADD2_TC1/HTML/
export const unset = "$";
export const list = (items: readonly string[]) => "(" + items.join(",") + ")";

export function real(value: number) {
  if (!Number.isFinite(value)) throw new Error("El IFC contiene una medida no finita.");
  const formatted = value.toPrecision(15).toUpperCase().split("E");
  const mantissa = formatted[0].includes(".") ? formatted[0] : formatted[0] + ".";
  return formatted.length === 1 ? mantissa : mantissa + "E" + formatted[1];
}

export function text(value: string) {
  // Encode UTF-16 code units with STEP's X2 directive, including literal backslashes.
  const escaped = value.replace(/[^ -~\\]+|\\/g, (run) => {
    const hex = run.split("").map((unit) => unit.charCodeAt(0).toString(16).padStart(4, "0")).join("");
    return "\\X2\\" + hex.toUpperCase() + "\\X0\\";
  });
  return "'" + escaped.replaceAll("'", "''") + "'";
}

export const label = (value: string) => text(Array.from(value).slice(0, 255).join(""));

const alphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$";

async function globalId(identity: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(identity));
  const bytes = new Uint8Array(digest, 0, 16);
  // A 128-bit identifier occupies 22 base-64 digits with four leading zero bits.
  let value = 0;
  let bits = 4;
  let result = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 6) {
      bits -= 6;
      result += alphabet[(value >>> bits) & 63];
    }
    value &= (1 << bits) - 1;
  }
  return result;
}

/** A local serializer for the subset of IFC4 entities emitted by Ark. */
export class IfcStep {
  private readonly lines: string[] = [];
  private readonly roots: { index: number; identity: string; type: string; attributes: string[] }[] = [];

  constructor(private readonly projectId: string) {}

  entity(type: string, ...attributes: string[]) {
    this.lines.push(type + list(attributes) + ";");
    return "#" + this.lines.length;
  }

  root(type: string, key: readonly string[], ...attributes: string[]) {
    const index = this.lines.length;
    this.roots.push({ index, identity: JSON.stringify([this.projectId, type, ...key]), type, attributes });
    this.lines.push("");
    return "#" + (index + 1);
  }

  async serialize() {
    const identities = new Set(this.roots.map(({ identity }) => identity));
    if (identities.size !== this.roots.length) throw new Error("Hay identidades IFC repetidas.");
    await Promise.all(this.roots.map(async ({ index, identity, type, attributes }) => {
      this.lines[index] = type + list([text(await globalId(identity)), unset, ...attributes]) + ";";
    }));
    const date = new Date().toISOString().slice(0, 19);
    return [
      "ISO-10303-21;",
      "HEADER;",
      "FILE_DESCRIPTION(('Ark architectural reconstruction'),'2;1');",
      "FILE_NAME('ark-model.ifc','" + date + "',('Ark'),('Ark'),'Ark','Ark','');",
      "FILE_SCHEMA(('IFC4'));",
      "ENDSEC;",
      "DATA;",
      ...this.lines.map((line, index) => "#" + (index + 1) + "=" + line),
      "ENDSEC;",
      "END-ISO-10303-21;",
      "",
    ].join("\r\n");
  }
}
