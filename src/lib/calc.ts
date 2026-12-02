// Lets a quantity be typed as a sum, e.g. "6.5 x 4 + 3" for several windows at once, or in feet and inches.

export function calc(input: string): number | null {
  const text = input
    // Feet and inches, as measured on site: 5'6 or 5'6" becomes 5.5
    .replace(/(\d+(?:\.\d+)?)\s*['’]\s*(\d+(?:\.\d+)?)?\s*(?:"|”|'')?/g, (_, feet, inches) => `(${feet}+${inches ?? 0}/12)`)
    .replace(/[x×]/gi, "*")
    .replace(/÷/g, "/")
    .replace(/,/g, "")
    .replace(/\s+/g, "");
  if (!text || !/^[\d.+\-*/()]+$/.test(text)) return null;
  let i = 0;

  function factor(): number {
    if (text[i] === "(") {
      i++;
      const value = sum();
      if (text[i] !== ")") throw new Error("bracket");
      i++;
      return value;
    }
    if (text[i] === "-") {
      i++;
      return -factor();
    }
    const match = /^\d*\.?\d+|^\d+\./.exec(text.slice(i));
    if (!match) throw new Error("number");
    i += match[0].length;
    return Number(match[0]);
  }
  function product(): number {
    let value = factor();
    while (text[i] === "*" || text[i] === "/") {
      const op = text[i++];
      const next = factor();
      value = op === "*" ? value * next : value / next;
    }
    return value;
  }
  function sum(): number {
    let value = product();
    while (text[i] === "+" || text[i] === "-") {
      const op = text[i++];
      const next = product();
      value = op === "+" ? value + next : value - next;
    }
    return value;
  }

  try {
    const value = sum();
    if (i !== text.length || !Number.isFinite(value)) return null;
    return Math.round(value * 1000) / 1000;
  } catch {
    return null;
  }
}
