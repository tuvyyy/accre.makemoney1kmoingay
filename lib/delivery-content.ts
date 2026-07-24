export type DeliveryFields = {
  account: string;
  links: string[];
  note: string;
  password: string;
  raw: string;
  txt: string;
  twoFactor: string;
};

function normalizeLabel(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .trim();
}

function append(current: string, value: string) {
  return current ? `${current}\n${value}` : value;
}

export function parseDeliveryContent(content: string): DeliveryFields {
  const links = Array.from(
    new Set(
      (content.match(/https?:\/\/[^\s]+/gi) ?? [])
        .map((value) => value.replace(/[),.;]+$/g, ""))
        .filter((value) => {
          try {
            return ["http:", "https:"].includes(new URL(value).protocol);
          } catch {
            return false;
          }
        }),
    ),
  );
  const textContent = links.reduce(
    (current, link) => current.split(link).join(""),
    content,
  );
  const fields: DeliveryFields = {
    account: "",
    links,
    note: "",
    password: "",
    raw: content.trim(),
    txt: "",
    twoFactor: "",
  };
  const lines = textContent
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const looseValues: string[] = [];

  for (const line of lines) {
    const separatorIndex = line.search(/[:：]/);

    if (separatorIndex === -1) {
      if (!fields.account && line.includes("|")) {
        const [account, password, twoFactor, ...rest] = line.split("|");
        fields.account = account?.trim() ?? "";
        fields.password = password?.trim() ?? "";
        fields.twoFactor = twoFactor?.trim() ?? "";
        fields.txt = line;
        if (rest.length > 0) fields.note = append(fields.note, rest.join("|").trim());
      } else if (!fields.account && line.includes("@")) {
        fields.account = line;
      } else {
        fields.note = append(fields.note, line);
      }
      continue;
    }

    const label = normalizeLabel(line.slice(0, separatorIndex));
    const value = line.slice(separatorIndex + 1).trim();

    if (["tai khoan", "account", "email", "username", "user", "login"].some((key) => label.includes(key))) {
      fields.account = value;
      continue;
    }
    if (["mat khau", "password", "pass"].some((key) => label.includes(key))) {
      fields.password = value;
      continue;
    }
    if (["2fa", "two factor", "otp", "totp", "secret"].some((key) => label.includes(key))) {
      fields.twoFactor = value;
      continue;
    }
    if (["txt", "raw", "du lieu goc", "noi dung goc"].some((key) => label.includes(key))) {
      fields.txt = value;
      continue;
    }
    if (["ghi chu", "note", "bao hanh", "huong dan"].some((key) => label.includes(key))) {
      fields.note = append(fields.note, value);
      continue;
    }

    looseValues.push(value);
  }

  if (!fields.account && looseValues[0]) fields.account = looseValues[0];
  if (!fields.password && looseValues[1]) fields.password = looseValues[1];
  if (!fields.twoFactor && looseValues[2]) fields.twoFactor = looseValues[2];
  if (!fields.note && looseValues.length > 3) fields.note = looseValues.slice(3).join("\n");

  return fields;
}
