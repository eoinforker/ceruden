/** A message flattened to one line keeps its headings and bullets mid-sentence, where they only read as noise. */
export function withoutFlattenedMarks(text: string): string {
  return text.replace(/([.!?:]) (?:[-*\u2022]|#{1,6}) (?=\S)/g, '$1 ')
}
