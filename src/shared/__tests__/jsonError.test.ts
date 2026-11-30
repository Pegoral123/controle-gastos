import { describe, expect, it } from 'vitest'
import { jsonErrorLocation } from '../jsonError'

describe('jsonErrorLocation', () => {
  it('JSON válido não tem erro', () => {
    expect(jsonErrorLocation('{"a": [1, 2.5e3, true, null, "x\\n"], "b": {}}')).toBeNull()
  })
  it('acha a linha do erro', () => {
    expect(jsonErrorLocation('{\n "a": 1,\n "b": ,\n}')).toEqual({ line: 3, column: 7 })
    expect(jsonErrorLocation('{\n "a": 1,\n}')).toMatchObject({ line: 3 })
    expect(jsonErrorLocation('{"a": 1')).toMatchObject({ line: 1 })
  })
})
