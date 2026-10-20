const letters: Readonly<Record<string, string>> = {
  ø: "o", ł: "l", đ: "d", ð: "d", ħ: "h", ı: "i",
  ß: "ss", æ: "ae", œ: "oe", þ: "th",
};

/** Fold plain navigation filters only; retain original text for labels, identity and source offsets. */
export function foldNavigationSearch(value: string): string {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/[øłđðħıßæœþ]/g, letter => letters[letter]);
}
