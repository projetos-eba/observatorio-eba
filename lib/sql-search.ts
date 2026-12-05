const letters = ["aáàãâäÁÀÃÂÄ", "eéêèëÉÊÈË", "iíîìïÍÎÌÏ", "oóôõòöÓÔÕÒÖ", "uúüûùÚÜÛÙ", "cçÇ"];
export function folded(expression: string) {
  return "lower(" + letters.reduce((sql, chars) =>
    [...chars.slice(1)].reduce((value, char) => `replace(${value},'${char}','${chars[0]}')`, sql),
    expression) + ")";
}

