/** Lowercases and turns every run of non-letters into one space: "Stock-Market CLOSE?" -> "stock market close". */
function normalize(text: string): string {
  return text.toLowerCase().replace(/[^a-z]+/g, " ").trim();
}

/**
 * The final prediction of a stream is always "STOCK MARKET CLOSE" with the options Red, Black and Green,
 * though capitalisation and punctuation vary. It has a 1000 point minimum bet.
 */
export function isFinalPrediction(title: string, optionTitles: string[]): boolean {
  if (!normalize(title).includes("stock market close")) {
    return false;
  }

  const options = new Set(optionTitles.map(normalize));
  return ["red", "black", "green"].every(colour => options.has(colour));
}
