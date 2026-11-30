// Acha a linha e a coluna do primeiro erro de sintaxe num texto JSON.
// O JSON.parse do V8 nem sempre informa a posição ("Unexpected token ','…").

export function jsonErrorLocation(text: string): { line: number; column: number } | null {
  let i = 0
  const n = text.length
  const fail = (): never => {
    throw i
  }
  const ws = (): void => {
    while (i < n && ' \t\n\r'.indexOf(text[i]!) >= 0) i++
  }
  const lit = (word: string): void => {
    if (text.startsWith(word, i)) i += word.length
    else fail()
  }
  const str = (): void => {
    if (text[i] !== '"') fail()
    i++
    while (i < n) {
      const c = text[i]!
      if (c === '"') {
        i++
        return
      }
      if (c === '\\') {
        i++
        const e = text[i]
        if (e === 'u') {
          if (!/^[0-9a-fA-F]{4}$/.test(text.slice(i + 1, i + 5))) fail()
          i += 5
        } else if (e !== undefined && '"\\/bfnrt'.includes(e)) i++
        else fail()
      } else if (c < ' ') fail()
      else i++
    }
    fail()
  }
  const num = (): void => {
    const m = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?/.exec(text.slice(i, i + 64))
    if (!m) fail()
    i += m![0].length
  }
  const value = (): void => {
    ws()
    const c = text[i]
    if (c === '{') {
      i++
      ws()
      if (text[i] === '}') {
        i++
        return
      }
      for (;;) {
        ws()
        str()
        ws()
        if (text[i] !== ':') fail()
        i++
        value()
        ws()
        if (text[i] === ',') {
          i++
          continue
        }
        if (text[i] === '}') {
          i++
          return
        }
        fail()
      }
    } else if (c === '[') {
      i++
      ws()
      if (text[i] === ']') {
        i++
        return
      }
      for (;;) {
        value()
        ws()
        if (text[i] === ',') {
          i++
          continue
        }
        if (text[i] === ']') {
          i++
          return
        }
        fail()
      }
    } else if (c === '"') str()
    else if (c === 't') lit('true')
    else if (c === 'f') lit('false')
    else if (c === 'n') lit('null')
    else num()
  }
  try {
    value()
    ws()
    if (i < n) fail()
    return null
  } catch (pos) {
    const at = Math.min(typeof pos === 'number' ? pos : 0, n)
    const before = text.slice(0, at)
    const line = before.split('\n').length
    const column = at - before.lastIndexOf('\n')
    return { line, column }
  }
}
